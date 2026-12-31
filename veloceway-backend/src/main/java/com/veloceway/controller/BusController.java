package com.veloceway.controller;

import com.veloceway.entity.RouteSchedule;
import com.veloceway.entity.Seat;
import com.veloceway.repository.RouteScheduleRepository;
import com.veloceway.repository.SeatRepository;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@RestController
@RequestMapping("/api/schedules")
public class BusController {

    private final RouteScheduleRepository scheduleRepository;
    private final SeatRepository seatRepository;

    public BusController(RouteScheduleRepository scheduleRepository, SeatRepository seatRepository) {
        this.scheduleRepository = scheduleRepository;
        this.seatRepository = seatRepository;
    }

    @GetMapping
    public ResponseEntity<List<RouteSchedule>> getAllSchedules() {
        return ResponseEntity.ok(scheduleRepository.findAll());
    }

    @GetMapping("/search")
    public ResponseEntity<List<RouteSchedule>> searchSchedules(
            @RequestParam String source,
            @RequestParam String destination,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {

        List<RouteSchedule> results = scheduleRepository
                .findBySourceCityIgnoreCaseAndDestinationCityIgnoreCaseAndDepartureTimeBetween(
                        source.trim(),
                        destination.trim(),
                        date.atStartOfDay(),
                        date.atTime(LocalTime.MAX)
                );
        return ResponseEntity.ok(results);
    }

    @GetMapping("/{scheduleId}/seats")
    public ResponseEntity<List<Seat>> getSeatsForSchedule(@PathVariable Long scheduleId) {
        return ResponseEntity.ok(seatRepository.findByScheduleIdOrderByIdAsc(scheduleId));
    }
}