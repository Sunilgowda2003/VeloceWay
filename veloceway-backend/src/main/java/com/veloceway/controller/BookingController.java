package com.veloceway.controller;

import com.veloceway.dto.BookingRequest;
import com.veloceway.dto.PromoRequest;
import com.veloceway.dto.PromoResponse;
import com.veloceway.dto.RatingRequest;
import com.veloceway.dto.SeatLockRequest;
import com.veloceway.entity.Booking;
import com.veloceway.entity.NotificationLog;
import com.veloceway.entity.Seat;
import com.veloceway.repository.BookingRepository;
import com.veloceway.repository.NotificationLogRepository;
import com.veloceway.service.BookingService;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/bookings")
public class BookingController {

    private final BookingService bookingService;
    private final BookingRepository bookingRepository;
    private final NotificationLogRepository notificationRepo;
    private final SimpMessagingTemplate messagingTemplate;

    public BookingController(BookingService bookingService,
                             BookingRepository bookingRepository,
                             NotificationLogRepository notificationRepo,
                             SimpMessagingTemplate messagingTemplate) {
        this.bookingService = bookingService;
        this.bookingRepository = bookingRepository;
        this.notificationRepo = notificationRepo;
        this.messagingTemplate = messagingTemplate;
    }

    @PostMapping("/lock-seat")
    public Seat lockOrReleaseSeat(@RequestBody SeatLockRequest request) {
        return bookingService.toggleSeatLock(request);
    }

    @PostMapping("/confirm")
    public Booking confirmBooking(@RequestBody BookingRequest request) {
        return bookingService.confirmBooking(request);
    }

    @GetMapping
    public List<Booking> getAllBookings(Authentication authentication) {

        boolean hasAccess = authentication.getAuthorities().stream()
                .anyMatch(authority ->
                        authority.getAuthority().equals("ROLE_ADMIN")
                        || authority.getAuthority().equals("ROLE_OPERATOR"));

        if (!hasAccess) {
            throw new RuntimeException(
                    "Unauthorized: Only admins and operators can view all bookings."
            );
        }

        return bookingRepository.findAll();
    }
    
    @GetMapping("/my-bookings")
    public List<Booking> getMyBookings(Authentication authentication) {

        String email = authentication.getName();

        return bookingRepository
                .findByUser_EmailIgnoreCaseOrderByBookedAtDesc(email);
    }

    @GetMapping("/pnr/{pnrNumber}")
    public Booking getByPnr(
            @PathVariable String pnrNumber,
            Authentication authentication) {

        Booking booking = bookingRepository.findByPnrNumber(pnrNumber.toUpperCase())
                .orElseThrow(() -> new RuntimeException(
                        "No booking found for PNR: " + pnrNumber));

        boolean isAdmin = authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_ADMIN"));

        if (!isAdmin && (booking.getUser() == null
                || !booking.getUser().getEmail().equalsIgnoreCase(authentication.getName()))) {
            throw new RuntimeException("Unauthorized: You can only view your own booking.");
        }

        return booking;
    }

    @PostMapping("/cancel/{pnrNumber}")
    public Booking cancelTicket(
            @PathVariable String pnrNumber,
            Authentication authentication) {

        return bookingService.cancelBooking(
                pnrNumber,
                authentication.getName()
        );
    }

    @PostMapping("/{pnrNumber}/swap-seat")
    public Booking swapTicketSeat(
            @PathVariable String pnrNumber,
            @RequestBody Map<String, Object> body,
            Authentication authentication) {

        String oldSeat = String.valueOf(body.get("oldSeatNumber"));
        Long newSeatId = Long.valueOf(String.valueOf(body.get("newSeatId")));

        return bookingService.swapSeat(
                pnrNumber,
                oldSeat,
                newSeatId,
                authentication.getName()
        );
    }

    @PostMapping("/validate-promo")
    public PromoResponse validatePromoCode(@RequestBody PromoRequest request) {
        double amount = (request.getOriginalAmount() != null) ? request.getOriginalAmount() : 0.0;
        return bookingService.validatePromo(request.getPromoCode(), amount);
    }

    @PostMapping("/{pnrNumber}/rate")
    public Booking rateJourney(
            @PathVariable String pnrNumber,
            @RequestBody RatingRequest request,
            Authentication authentication) {

        return bookingService.rateCoach(
                pnrNumber,
                request,
                authentication.getName()
        );
    }
    
    @PostMapping("/checkin/{pnrNumber}")
    public Booking checkInGate(
            @PathVariable String pnrNumber,
            Authentication authentication) {

        return bookingService.checkInPassenger(
                pnrNumber,
                authentication.getName()
        );
    }

    @GetMapping("/manifest/{scheduleId}")
    public List<Booking> getScheduleManifest(
            @PathVariable Long scheduleId,
            Authentication authentication) {

        boolean hasAccess = authentication.getAuthorities().stream()
                .anyMatch(authority ->
                        authority.getAuthority().equals("ROLE_ADMIN")
                        || authority.getAuthority().equals("ROLE_OPERATOR"));

        if (!hasAccess) {
            throw new RuntimeException(
                    "Unauthorized: Only admins and operators can access the manifest."
            );
        }

        return bookingService.getManifestForSchedule(scheduleId);
    }

    @PostMapping("/alerts/broadcast")
    public Map<String, String> broadcastHighwayAlert(
            @RequestBody Map<String, String> payload,
            Authentication authentication) {

        boolean hasAccess = authentication.getAuthorities().stream()
                .anyMatch(authority ->
                        authority.getAuthority().equals("ROLE_ADMIN")
                        || authority.getAuthority().equals("ROLE_OPERATOR"));

        if (!hasAccess) {
            throw new RuntimeException(
                    "Unauthorized: Only admins and operators can broadcast alerts."
            );
        }

        messagingTemplate.convertAndSend("/topic/alerts", payload);

        return Collections.singletonMap(
                "status", "Broadcasted to all live passengers"
        );
    }

    @GetMapping("/notifications/{email}")
    public List<NotificationLog> getUserNotifications(
            @PathVariable String email,
            Authentication authentication) {

        boolean isAdmin = authentication.getAuthorities().stream()
                .anyMatch(authority ->
                        authority.getAuthority().equals("ROLE_ADMIN"));

        if (!isAdmin && !email.equalsIgnoreCase(authentication.getName())) {
            throw new RuntimeException(
                    "Unauthorized: You can only view your own notifications."
            );
        }

        return notificationRepo.findByUserEmailOrderByCreatedAtDesc(email);
    }
    
    @DeleteMapping("/{pnrNumber}")
    public Map<String, String> deleteTicket(@PathVariable String pnrNumber, Authentication authentication) {
        Booking booking = bookingRepository.findByPnrNumber(pnrNumber.trim().toUpperCase())
                .orElseThrow(() -> new RuntimeException("Booking not found for PNR: " + pnrNumber));

        String requesterEmail = authentication != null ? authentication.getName() : "";
        boolean isAdmin = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));

        if (!isAdmin && (booking.getUser() == null
                || !booking.getUser().getEmail().equalsIgnoreCase(requesterEmail))) {

            throw new RuntimeException(
                    "Unauthorized: You can only remove your own boarding passes."
            );
        }

        if ("CONFIRMED".equalsIgnoreCase(booking.getBookingStatus())) {
            throw new RuntimeException("Cancel active ticket " + booking.getPnrNumber() + " first before removing it.");
        }

        bookingRepository.delete(booking);
        return Collections.singletonMap("message", "Ticket " + booking.getPnrNumber() + " removed permanently.");
    }
}