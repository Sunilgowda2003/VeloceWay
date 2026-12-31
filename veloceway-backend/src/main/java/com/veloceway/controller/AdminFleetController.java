package com.veloceway.controller;

import com.veloceway.dto.ScheduleCreateRequest;
import com.veloceway.entity.Booking;
import com.veloceway.entity.Bus;
import com.veloceway.entity.RouteSchedule;
import com.veloceway.entity.Seat;
import com.veloceway.repository.BookingRepository;
import com.veloceway.repository.BusRepository;
import com.veloceway.repository.RouteScheduleRepository;
import com.veloceway.repository.SeatRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/admin")
public class AdminFleetController {

    private final BusRepository busRepository;
    private final RouteScheduleRepository scheduleRepository;
    private final SeatRepository seatRepository;
    private final BookingRepository bookingRepository;

    public AdminFleetController(BusRepository busRepository,
                                RouteScheduleRepository scheduleRepository,
                                SeatRepository seatRepository,
                                BookingRepository bookingRepository) {
        this.busRepository = busRepository;
        this.scheduleRepository = scheduleRepository;
        this.seatRepository = seatRepository;
        this.bookingRepository = bookingRepository;
    }

    @PostMapping("/checkin/{pnrNumber}")
    @Transactional
    public Booking checkInPassenger(@PathVariable String pnrNumber) {
        Booking booking = bookingRepository.findByPnrNumber(pnrNumber.trim().toUpperCase())
                .orElseThrow(() -> new RuntimeException("Invalid PNR: Ticket not found."));

        if ("CANCELLED".equalsIgnoreCase(booking.getBookingStatus())) {
            throw new RuntimeException("Boarding Denied: Ticket " + booking.getPnrNumber() + " was CANCELLED.");
        }
        if ("BOARDED".equalsIgnoreCase(booking.getBookingStatus())) {
            throw new RuntimeException("Already Checked In: Passenger boarded at " + booking.getCheckedInAt());
        }

        booking.setBookingStatus("BOARDED");
        booking.setCheckedInAt(LocalDateTime.now());
        return bookingRepository.save(booking);
    }

    @PostMapping("/schedules")
    @Transactional
    public RouteSchedule createScheduleWithSeats(@RequestBody ScheduleCreateRequest req) {
        Bus bus = new Bus();
        bus.setOperatorName(req.getOperatorName() != null ? req.getOperatorName().trim() : "VeloceWay Prime");
        bus.setBusNumber(req.getBusNumber().trim().toUpperCase());
        bus.setCoachType(req.getCoachType().trim());
        bus.setTotalSeats(36);
        bus.setAmenities(req.getAmenities() != null && !req.getAmenities().isBlank()
                ? req.getAmenities().trim()
                : "Starlink WiFi,Live GPS,Charging Port,Blanket & Pillow");
        bus.setRating(4.9);
        Bus savedBus = busRepository.save(bus);

        RouteSchedule schedule = new RouteSchedule();
        schedule.setBus(savedBus);
        schedule.setSourceCity(req.getSourceCity().trim());
        schedule.setDestinationCity(req.getDestinationCity().trim());
        schedule.setBoardingPoint(req.getBoardingPoint().trim());
        schedule.setDroppingPoint(req.getDroppingPoint().trim());
        schedule.setDepartureTime(LocalDateTime.parse(req.getDepartureTime()));
        schedule.setArrivalTime(LocalDateTime.parse(req.getArrivalTime()));
        schedule.setBaseFare(req.getBaseFare());
        schedule.setStatus("SCHEDULED");
        RouteSchedule savedSchedule = scheduleRepository.save(schedule);

        List<Seat> seats = new ArrayList<>();
        String[] decks = {"LOWER", "UPPER"};
        for (String deck : decks) {
            String prefix = deck.equals("LOWER") ? "L" : "U";
            double discount = deck.equals("UPPER") ? -100.0 : 0.0;
            for (int i = 1; i <= 18; i++) {
                Seat seat = new Seat();
                seat.setSchedule(savedSchedule);
                seat.setSeatNumber(prefix + i);
                seat.setDeck(deck);
                seat.setSeatType("SLEEPER");
                seat.setPrice(savedSchedule.getBaseFare() + discount);
                seat.setStatus(i == 5 && deck.equals("LOWER") ? Seat.SeatStatus.LADIES_ONLY : Seat.SeatStatus.AVAILABLE);
                seats.add(seat);
            }
        }
        seatRepository.saveAll(seats);

        return savedSchedule;
    }
}