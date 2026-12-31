package com.veloceway.service;

import com.veloceway.dto.BookingRequest;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import com.veloceway.dto.PromoResponse;
import com.veloceway.dto.RatingRequest;
import com.veloceway.dto.SeatEventMessage;
import com.veloceway.dto.SeatLockRequest;
import com.veloceway.entity.*;
import com.veloceway.repository.*;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class BookingService {

    private final SeatRepository seatRepository;
    private final BookingRepository bookingRepository;
    private final RouteScheduleRepository scheduleRepository;
    private final UserRepository userRepository;
    private final BusRepository busRepository;
    private final WalletTransactionRepository walletRepo;
    private final NotificationLogRepository notificationRepo;
    private final SimpMessagingTemplate messagingTemplate;

    public BookingService(SeatRepository seatRepository,
                          BookingRepository bookingRepository,
                          RouteScheduleRepository scheduleRepository,
                          UserRepository userRepository,
                          BusRepository busRepository,
                          WalletTransactionRepository walletRepo,
                          NotificationLogRepository notificationRepo,
                          SimpMessagingTemplate messagingTemplate) {
        this.seatRepository = seatRepository;
        this.bookingRepository = bookingRepository;
        this.scheduleRepository = scheduleRepository;
        this.userRepository = userRepository;
        this.busRepository = busRepository;
        this.walletRepo = walletRepo;
        this.notificationRepo = notificationRepo;
        this.messagingTemplate = messagingTemplate;
    }

    public PromoResponse validatePromo(String rawCode, double originalAmount) {
        if (rawCode == null || rawCode.trim().isEmpty()) {
            throw new RuntimeException("Please enter a promo code.");
        }
        if (originalAmount <= 0) {
            throw new RuntimeException("Select at least one berth before applying a promo code.");
        }

        String code = rawCode.trim().toUpperCase();
        double discount;
        String message;

        switch (code) {
            case "VELOCE20":
                discount = Math.min(originalAmount * 0.20, 400.0);
                message = "20% Executive Discount applied (up to ₹400 off)!";
                break;
            case "FIRST500":
                if (originalAmount < 1500.0) {
                    throw new RuntimeException("FIRST500 requires a minimum booking value of ₹1,500.");
                }
                discount = 500.0;
                message = "Flat ₹500 First-Ride Reward applied!";
                break;
            case "WEEKEND15":
                discount = Math.round(originalAmount * 0.15);
                message = "15% Weekend Express Discount applied!";
                break;
            default:
                throw new RuntimeException("Invalid promo code. Try VELOCE20, FIRST500, or WEEKEND15.");
        }

        double finalAmount = Math.max(0.0, originalAmount - discount);
        return new PromoResponse(code, discount, finalAmount, message);
    }


@Transactional
public Seat toggleSeatLock(SeatLockRequest request) {

    // Get the authenticated user's email from the JWT security context
    Authentication authentication =
            SecurityContextHolder.getContext().getAuthentication();
    
   

    if (authentication == null
            || !authentication.isAuthenticated()
            || "anonymousUser".equals(authentication.getName())) {
        throw new RuntimeException("User is not authenticated.");
    }

    String currentUserEmail = authentication.getName();

    if (request.getSeatId() == null) {
        throw new RuntimeException("Seat ID is required.");
    }

    Seat seat = seatRepository.findByIdForUpdate(request.getSeatId())
            .orElseThrow(() -> new RuntimeException("Seat not found"));

    if (seat.getStatus() == Seat.SeatStatus.BOOKED) {
        throw new RuntimeException(
                "Seat " + seat.getSeatNumber() + " is already booked."
        );
    }

    LocalDateTime now = LocalDateTime.now();

    if (request.isLock()) {

        // Prevent locking a seat held by another passenger
        if (seat.getStatus() == Seat.SeatStatus.LOCKED
                && seat.getLockExpiresAt() != null
                && seat.getLockExpiresAt().isAfter(now)
                && !currentUserEmail.equalsIgnoreCase(
                        seat.getLockedByUserEmail())) {

            throw new RuntimeException(
                    "Seat " + seat.getSeatNumber()
                    + " is temporarily held by another passenger."
            );
        }

        // Lock or renew the seat lock
        seat.setStatus(Seat.SeatStatus.LOCKED);
        seat.setLockedByUserEmail(currentUserEmail);
        seat.setLockExpiresAt(now.plusMinutes(5));

    } else {
        // Only the passenger who locked the seat can release it
        if (seat.getStatus() == Seat.SeatStatus.LOCKED) {

            if (seat.getLockedByUserEmail() == null
                    || !currentUserEmail.equalsIgnoreCase(
                            seat.getLockedByUserEmail())) {

                throw new RuntimeException(
                        "Unauthorized: You cannot release a seat locked by another passenger."
                );
            }

            seat.setStatus(Seat.SeatStatus.AVAILABLE);
            seat.setLockedByUserEmail(null);
            seat.setLockExpiresAt(null);
        }
    }

    Seat savedSeat = seatRepository.save(seat);

 // Broadcast only after successful transaction commit
 TransactionSynchronizationManager.registerSynchronization(
         new TransactionSynchronization() {
             @Override
             public void afterCommit() {
                 broadcastSeatUpdate(savedSeat);
             }
         }
 );

 return savedSeat;
}


@Transactional
public Booking confirmBooking(BookingRequest request) {

    RouteSchedule schedule = scheduleRepository.findById(request.getScheduleId())
            .orElseThrow(() -> new RuntimeException("Route schedule not found"));

    // Get authenticated user from JWT
    Authentication authentication =
            SecurityContextHolder.getContext().getAuthentication();

    if (authentication == null
            || !authentication.isAuthenticated()
            || "anonymousUser".equals(authentication.getName())) {
        throw new RuntimeException("User is not authenticated.");
    }

    String authenticatedEmail = authentication.getName();

    

 // Validate selected seat IDs
    List<Long> requestedSeatIds = request.getSeatIds();

    if (requestedSeatIds == null || requestedSeatIds.isEmpty()) {
        throw new RuntimeException("Please select at least one seat.");
    }

    if (requestedSeatIds.stream().distinct().count() != requestedSeatIds.size()) {
        throw new RuntimeException("Duplicate seat selection is not allowed.");
    }

    // Lock selected seats in sorted ID order
    List<Seat> seatsToBook = seatRepository.findAllByIdInForUpdate(
            requestedSeatIds.stream()
                    .sorted()
                    .toList()
    );

    if (seatsToBook.size() != requestedSeatIds.size()) {
        throw new RuntimeException("One or more selected seats are invalid.");
    }

    if (seatsToBook.isEmpty()) {
        throw new RuntimeException("No valid seats selected.");
    }
    
    User user = userRepository.findByEmailForUpdate(authenticatedEmail)
            .orElseThrow(() -> new RuntimeException(
                    "Authenticated user account not found."
            ));

    // Validate that all selected seats belong to the requested schedule
    for (Seat seat : seatsToBook) {
        if (!seat.getSchedule().getId().equals(schedule.getId())) {
            throw new RuntimeException(
                    "Seat " + seat.getSeatNumber()
                    + " does not belong to the selected schedule."
            );
        }
    }

    // 1. Co-Passenger Gender Safety Validation
    List<String> genders = request.getPassengerGenders() != null
            ? request.getPassengerGenders()
            : List.of();

    for (int i = 0; i < seatsToBook.size(); i++) {
        Seat seat = seatsToBook.get(i);

        String gender = i < genders.size()
                ? genders.get(i).trim().toUpperCase()
                : "M";

        if (seat.getStatus() == Seat.SeatStatus.LADIES_ONLY
                && !"F".equals(gender)) {
            throw new RuntimeException(
                    "Safety Policy: Berth " + seat.getSeatNumber()
                    + " is reserved exclusively for female travelers."
            );
        }
    }

    List<Seat> allScheduleSeats =
            seatRepository.findByScheduleIdOrderByIdAsc(schedule.getId());

    long bookedCount = allScheduleSeats.stream()
            .filter(s -> s.getStatus() == Seat.SeatStatus.BOOKED)
            .count();

    double occupancyRatio = allScheduleSeats.isEmpty()
            ? 0.0
            : (double) bookedCount / allScheduleSeats.size();

    double surgeMultiplier = occupancyRatio >= 0.75 ? 1.15 : 1.0;

    double hubMultiplier = 1.0;

    double berthFareTotal = 0.0;
    List<String> seatLabels = new ArrayList<>();

    for (Seat seat : seatsToBook) {

        // Check whether the seat is already booked
        if (seat.getStatus() == Seat.SeatStatus.BOOKED) {
            throw new RuntimeException(
                    "Seat " + seat.getSeatNumber() + " is already booked."
            );
        }

        // Verify that the seat is locked by the authenticated passenger
        if (seat.getStatus() != Seat.SeatStatus.LOCKED
                || seat.getLockedByUserEmail() == null
                || !authenticatedEmail.equalsIgnoreCase(
                        seat.getLockedByUserEmail())
                || seat.getLockExpiresAt() == null
                || !seat.getLockExpiresAt().isAfter(LocalDateTime.now())) {

            throw new RuntimeException(
                    "Seat " + seat.getSeatNumber()
                    + " is not locked by you or the seat lock has expired. "
                    + "Please select the seat again."
            );
        }

        // Confirm the seat
        seat.setStatus(Seat.SeatStatus.BOOKED);
        seat.setLockedByUserEmail(null);
        seat.setLockExpiresAt(null);

        berthFareTotal += Math.round(
                seat.getPrice() * hubMultiplier * surgeMultiplier
        );

        seatLabels.add(seat.getSeatNumber());
    }

    // 2. Journey Add-Ons Calculation
    int paxCount = seatsToBook.size();
    double addOnsCost = 0.0;
    boolean hasZeroCancel = false;

    List<String> addOnLabels = new ArrayList<>();

    if (request.getAddOns() != null) {
        for (String code : request.getAddOns()) {

            switch (code.trim().toUpperCase()) {

                case "INSURANCE" -> {
                    addOnsCost += 29.0 * paxCount;
                    addOnLabels.add("Travel Insurance");
                }

                case "ZERO_CANCEL" -> {
                    addOnsCost += 79.0 * paxCount;
                    hasZeroCancel = true;
                    addOnLabels.add("Zero-Cancellation");
                }

                case "MEAL" -> {
                    addOnsCost += 149.0 * paxCount;
                    addOnLabels.add("Gourmet Meal Box");
                }
            }
        }
    }

    double totalFare = berthFareTotal + addOnsCost;
    double discountAmount = 0.0;
    String appliedPromo = null;

    if (request.getPromoCode() != null
            && !request.getPromoCode().isBlank()) {

        PromoResponse promo =
                validatePromo(request.getPromoCode(), totalFare);

        discountAmount = promo.getDiscountAmount();
        totalFare = promo.getFinalAmount();
        appliedPromo = promo.getPromoCode();
    }

    String pnr = "VW-" +
            UUID.randomUUID().toString().substring(0, 6).toUpperCase();

    // 3. Validate Wallet Balance
    if (user.getWalletBalance() < totalFare) {
        throw new RuntimeException(
                "Insufficient wallet balance. Available balance: ₹"
                + user.getWalletBalance()
                + ", Required amount: ₹"
                + totalFare
        );
    }

    // 4. Deduct Wallet Balance
    user.setWalletBalance(user.getWalletBalance() - totalFare);
    userRepository.save(user);

    // 5. Save Wallet Transaction
    walletRepo.save(new WalletTransaction(
            user.getEmail(),
            "DEBIT",
            totalFare,
            user.getWalletBalance(),
            "Ticket Booking (" + pnr + " • "
                    + schedule.getSourceCity() + " → "
                    + schedule.getDestinationCity() + ")"
    ));

    seatRepository.saveAll(seatsToBook);
   

    // 6. Create Booking
    Booking booking = new Booking();

    booking.setPnrNumber(pnr);
    booking.setUser(user);
    booking.setSchedule(schedule);
    booking.setBookedSeats(String.join(", ", seatLabels));
    booking.setPassengerNames(request.getPassengerNames());
    booking.setPassengerGenders(String.join(", ", genders));
    booking.setAddOnsSummary(
            addOnLabels.isEmpty()
                    ? "None"
                    : String.join(", ", addOnLabels)
    );
    booking.setAddOnsTotal(addOnsCost);
    booking.setZeroCancellation(hasZeroCancel);
    booking.setPromoCode(appliedPromo);
    booking.setDiscountAmount(discountAmount);
    booking.setTotalAmount(totalFare);
    booking.setBookingStatus("CONFIRMED");

    booking.setSelectedBoardingHub(
            request.getSelectedBoardingHub() != null
                    ? request.getSelectedBoardingHub()
                    : schedule.getBoardingPoint()
    );

    booking.setSelectedDroppingHub(
            request.getSelectedDroppingHub() != null
                    ? request.getSelectedDroppingHub()
                    : schedule.getDroppingPoint()
    );

    Booking savedBooking = bookingRepository.save(booking);
    
 // Broadcast seat updates only after successful transaction commit
    TransactionSynchronizationManager.registerSynchronization(
            new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    seatsToBook.forEach(BookingService.this::broadcastSeatUpdate);
                }
            }
    );

    // 7. Log Automated WhatsApp & Email Dispatch
    notificationRepo.save(new NotificationLog(
            user.getEmail(),
            "WHATSAPP",
            "E-Ticket Dispatched (" + pnr + ")",
            "Berths " + String.join(", ", seatLabels)
                    + " confirmed for "
                    + schedule.getSourceCity() + " → "
                    + schedule.getDestinationCity() + "."
    ));

    return savedBooking;
}


    @Transactional
    public Booking cancelBooking(String pnrNumber, String requesterEmail) {
    	Booking booking = bookingRepository
    	        .findByPnrNumberForUpdate(pnrNumber.trim().toUpperCase())
    	        .orElseThrow(() -> new RuntimeException(
    	                "Booking not found for PNR: " + pnrNumber
    	        ));
        
     // Verify that the booking belongs to the authenticated passenger
        if (booking.getUser() == null
                || !booking.getUser().getEmail().equalsIgnoreCase(requesterEmail)) {
            throw new RuntimeException(
                    "Unauthorized: You can only cancel your own bookings."
            );
        }

        if ("CANCELLED".equalsIgnoreCase(booking.getBookingStatus())) {
            throw new RuntimeException("This ticket is already cancelled.");
        }
        if ("BOARDED".equalsIgnoreCase(booking.getBookingStatus())) {
            throw new RuntimeException("Cannot cancel a ticket after gate check-in.");
        }

        String[] seatLabels = booking.getBookedSeats().split(",");

        List<Seat> scheduleSeats =
                seatRepository.findByScheduleIdOrderByIdAsc(
                        booking.getSchedule().getId()
                );

        for (String label : seatLabels) {
            String cleanLabel = label.trim();

            for (Seat seat : scheduleSeats) {
                if (seat.getSeatNumber().equalsIgnoreCase(cleanLabel)) {
                    seat.setStatus(Seat.SeatStatus.AVAILABLE);
                    seat.setLockedByUserEmail(null);
                    seat.setLockExpiresAt(null);

                    Seat savedSeat = seatRepository.save(seat);

                    TransactionSynchronizationManager.registerSynchronization(
                            new TransactionSynchronization() {
                                @Override
                                public void afterCommit() {
                                    broadcastSeatUpdate(savedSeat);
                                }
                            }
                    );
                }
            }
        }
        User user = booking.getUser();
        boolean fullRefund = Boolean.TRUE.equals(booking.getZeroCancellation());
        double refundRate = fullRefund ? 1.0 : 0.85;
        double refundAmount = Math.round(booking.getTotalAmount() * refundRate * 100.0) / 100.0;

        user.setWalletBalance(user.getWalletBalance() + refundAmount);
        userRepository.save(user);

        walletRepo.save(new WalletTransaction(
                user.getEmail(), "CREDIT", refundAmount, user.getWalletBalance(),
                (fullRefund ? "100% Zero-Cancel Refund (" : "85% Cancellation Refund (") + booking.getPnrNumber() + ")"
        ));

        notificationRepo.save(new NotificationLog(
                user.getEmail(),
                "EMAIL",
                "Refund Credited (" + booking.getPnrNumber() + ")",
                "₹" + refundAmount + " has been credited to your VeloceWay Wallet."
        ));

        booking.setBookingStatus("CANCELLED");
        return bookingRepository.save(booking);
    }


@Transactional
public Booking rateCoach(
        String pnrNumber,
        RatingRequest req,
        String requesterEmail) {

    Booking booking = bookingRepository.findByPnrNumber(
            pnrNumber.trim().toUpperCase()
    ).orElseThrow(() ->
            new RuntimeException("Booking not found for PNR: " + pnrNumber)
    );

    // Verify booking ownership
    if (booking.getUser() == null
            || !booking.getUser().getEmail().equalsIgnoreCase(requesterEmail)) {
        throw new RuntimeException(
                "Unauthorized: You can only rate your own booking."
        );
    }

    if ("CANCELLED".equalsIgnoreCase(booking.getBookingStatus())) {
        throw new RuntimeException("Cancelled tickets cannot be rated.");
    }

    if (booking.getPassengerRating() != null) {
        throw new RuntimeException("You have already rated this journey.");
    }

    int stars = Math.max(1, Math.min(5,
            req.getStars() != null ? req.getStars() : 5));

    booking.setPassengerRating(stars);
    booking.setReviewComment(req.getComment());

    Booking savedBooking = bookingRepository.save(booking);

    Bus bus = booking.getSchedule().getBus();

    double updatedRating = Math.round(
            ((bus.getRating() * 9.0) + stars) / 10.0 * 10.0
    ) / 10.0;

    bus.setRating(updatedRating);
    busRepository.save(bus);

    return savedBooking;
}


@Transactional
public Booking checkInPassenger(String pnrNumber, String requesterEmail) {

    Booking booking = bookingRepository.findByPnrNumber(
            pnrNumber.trim().toUpperCase()
    ).orElseThrow(() ->
            new RuntimeException("Invalid PNR: " + pnrNumber)
    );

 // Reject cancelled bookings
    if ("CANCELLED".equalsIgnoreCase(booking.getBookingStatus())) {
        throw new RuntimeException(
                "Ticket " + pnrNumber + " was cancelled and cannot board."
        );
    }

    // Reject duplicate check-ins
    if ("BOARDED".equalsIgnoreCase(booking.getBookingStatus())
            || Boolean.TRUE.equals(booking.getBoarded())) {
        throw new RuntimeException(
                "This passenger has already checked in."
        );
    }

    booking.setBookingStatus("BOARDED");
    booking.setBoarded(true);
    booking.setCheckedInAt(LocalDateTime.now());

    Booking saved = bookingRepository.save(booking);

    notificationRepo.save(new NotificationLog(
            saved.getUser().getEmail(),
            "WHATSAPP",
            "Gate Boarding Verified (" + pnrNumber + ")",
            "Welcome aboard " + saved.getSchedule().getBus().getOperatorName()
                    + " (" + saved.getSchedule().getBus().getBusNumber() + ")."
    ));

    messagingTemplate.convertAndSend(
            "/topic/schedule/" + saved.getSchedule().getId() + "/manifest",
            saved
    );

    return saved;
}

    public List<Booking> getManifestForSchedule(Long scheduleId) {
        return bookingRepository.findByScheduleIdOrderByBookedAtDesc(scheduleId);
    }

    @Scheduled(fixedRate = 30000)
    @Transactional
    public void releaseExpiredSeatLocks() {
        List<Seat> expiredSeats = seatRepository.findByStatusAndLockExpiresAtBefore(
                Seat.SeatStatus.LOCKED, LocalDateTime.now()
        );
        for (Seat seat : expiredSeats) {
            seat.setStatus(Seat.SeatStatus.AVAILABLE);
            seat.setLockedByUserEmail(null);
            seat.setLockExpiresAt(null);
            seatRepository.save(seat);
            broadcastSeatUpdate(seat);
        }
    }

    private void broadcastSeatUpdate(Seat seat) {
        SeatEventMessage event = new SeatEventMessage(
                seat.getId(),
                seat.getSeatNumber(),
                seat.getStatus().name(),
                seat.getLockedByUserEmail()
        );
        messagingTemplate.convertAndSend(
                "/topic/schedule/" + seat.getSchedule().getId() + "/seats",
                event
        );
    }
    

@Transactional
public Booking swapSeat(
        String pnrNumber,
        String oldSeatNumber,
        Long newSeatId,
        String requesterEmail) {

    // 1. Find booking
	Booking booking = bookingRepository
	        .findByPnrNumberForUpdate(pnrNumber.trim().toUpperCase())
	        .orElseThrow(() -> new RuntimeException("Booking not found."));
	
    // 2. Verify booking ownership
    if (booking.getUser() == null
            || !booking.getUser().getEmail().equalsIgnoreCase(requesterEmail)) {
        throw new RuntimeException(
                "Unauthorized: You can only swap seats on your own booking.");
    }

    // 3. Allow swapping only confirmed bookings
    if (!"CONFIRMED".equalsIgnoreCase(booking.getBookingStatus())) {
        throw new RuntimeException(
                "Only confirmed bookings can have their seats swapped.");
    }

    // 4. Verify old seat belongs to this booking
    List<String> bookedSeats = new ArrayList<>(
            java.util.Arrays.asList(booking.getBookedSeats().split("\\s*,\\s*")));

    int oldSeatIndex = -1;

    for (int i = 0; i < bookedSeats.size(); i++) {
        if (bookedSeats.get(i).equalsIgnoreCase(oldSeatNumber.trim())) {
            oldSeatIndex = i;
            break;
        }
    }

    if (oldSeatIndex == -1) {
        throw new RuntimeException(
                "The selected old seat does not belong to this booking.");
    }

 // Lock both seats before validating or modifying them
    List<Seat> lockedSeats = seatRepository.findAllByIdInForUpdate(
            List.of(
                    // IDs are sorted by the repository query
                    seatRepository.findByScheduleIdOrderByIdAsc(
                            booking.getSchedule().getId()
                    ).stream()
                            .filter(s -> s.getSeatNumber()
                                    .equalsIgnoreCase(oldSeatNumber.trim()))
                            .map(Seat::getId)
                            .findFirst()
                            .orElseThrow(() -> new RuntimeException("Old seat not found.")),
                    newSeatId
            )
    );

    Seat oldSeat = lockedSeats.stream()
            .filter(s -> s.getSeatNumber()
                    .equalsIgnoreCase(oldSeatNumber.trim()))
            .findFirst()
            .orElseThrow(() -> new RuntimeException("Old seat not found."));

    Seat newSeat = lockedSeats.stream()
            .filter(s -> s.getId().equals(newSeatId))
            .findFirst()
            .orElseThrow(() -> new RuntimeException("New seat not found."));

    // 6. Validate new seat belongs to the same schedule
    if (newSeat.getSchedule() == null
            || !newSeat.getSchedule().getId().equals(booking.getSchedule().getId())) {
        throw new RuntimeException(
                "The new seat does not belong to this booking's schedule.");
    }

    // 7. Validate seat availability
    if (oldSeat.getStatus() != Seat.SeatStatus.BOOKED) {
        throw new RuntimeException("The old seat is not currently booked.");
    }

    if (newSeat.getStatus() != Seat.SeatStatus.AVAILABLE) {
        throw new RuntimeException("The new seat is not available.");
    }
    
 // 8. Deduct ₹50 seat swap fee from passenger wallet
    User user = userRepository.findByEmailForUpdate(
            booking.getUser().getEmail()
    ).orElseThrow(() -> new RuntimeException("User not found."));

    double swapFee = 50.0;

    if (user.getWalletBalance() < swapFee) {
        throw new RuntimeException(
                "Insufficient wallet balance. ₹50 is required for a seat swap."
        );
    }

    user.setWalletBalance(user.getWalletBalance() - swapFee);
    userRepository.save(user);

    // Save wallet debit transaction
    walletRepo.save(new WalletTransaction(
            user.getEmail(),
            "DEBIT",
            swapFee,
            user.getWalletBalance(),
            "Seat Swap Fee (" + booking.getPnrNumber() + ")"
    ));

    // 8. Release old seat
    oldSeat.setStatus(Seat.SeatStatus.AVAILABLE);
    oldSeat.setLockedByUserEmail(null);
    oldSeat.setLockExpiresAt(null);

    // 9. Book new seat
    newSeat.setStatus(Seat.SeatStatus.BOOKED);
    newSeat.setLockedByUserEmail(null);
    newSeat.setLockExpiresAt(null);

    // 10. Update booking seat details
    bookedSeats.set(oldSeatIndex, newSeat.getSeatNumber());
    booking.setBookedSeats(String.join(", ", bookedSeats));

    // 11. Save and broadcast seat updates
    seatRepository.save(oldSeat);
    seatRepository.save(newSeat);

    Booking savedBooking = bookingRepository.save(booking);

    // Broadcast seat updates only after the transaction commits
    TransactionSynchronizationManager.registerSynchronization(
            new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    broadcastSeatUpdate(oldSeat);
                    broadcastSeatUpdate(newSeat);
                }
            }
    );

    return savedBooking;

}
}