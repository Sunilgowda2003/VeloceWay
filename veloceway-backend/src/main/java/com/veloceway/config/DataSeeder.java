package com.veloceway.config;


import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.veloceway.entity.Bus;
import com.veloceway.entity.RouteSchedule;
import com.veloceway.entity.Seat;
import com.veloceway.entity.User;

import com.veloceway.repository.BusRepository;
import com.veloceway.repository.RouteScheduleRepository;
import com.veloceway.repository.SeatRepository;
import com.veloceway.repository.UserRepository;

import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Component
public class DataSeeder implements CommandLineRunner {


    private final UserRepository userRepository;
    private final BusRepository busRepository;
    private final RouteScheduleRepository scheduleRepository;
    private final SeatRepository seatRepository;
    private final PasswordEncoder passwordEncoder;
    
    private static final Logger logger =
            LoggerFactory.getLogger(DataSeeder.class);

    public DataSeeder(UserRepository userRepository,
                      BusRepository busRepository,
                      RouteScheduleRepository scheduleRepository,
                      SeatRepository seatRepository,
                      PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.busRepository = busRepository;
        this.scheduleRepository = scheduleRepository;
        this.seatRepository = seatRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        if (busRepository.count() > 0) {
            return; // Prevent duplicate seeding on restart
        }

       
     // 1. Seed Default Admin
        User admin = new User();
        admin.setFullName("Sunil J S");
        admin.setEmail("sunil@veloceway.in");
        admin.setPassword(passwordEncoder.encode("veloce123"));
        admin.setPhone("+91 9876543210");
        admin.setRole(User.Role.ADMIN);
        admin.setWalletBalance(2500.0);
        userRepository.save(admin);

        // 2. Seed Luxury Coaches
        Bus bus1 = new Bus();
        bus1.setOperatorName("VeloceWay Prime");
        bus1.setBusNumber("KA-01-VW-9600");
        bus1.setCoachType("Volvo 9600 Multi-Axle A/C Sleeper (2+1)");
        bus1.setTotalSeats(36);
        bus1.setAmenities("Starlink WiFi,Live GPS,Personal TV,Blanket & Pillow,USB-C Fast Charge");
        bus1.setRating(4.9);

        Bus bus2 = new Bus();
        bus2.setOperatorName("VeloceWay Executive");
        bus2.setBusNumber("KA-51-VW-7744");
        bus2.setCoachType("Scania Metrolink HD A/C Sleeper (2+1)");
        bus2.setTotalSeats(36);
        bus2.setAmenities("High-Speed WiFi,Live GPS,Reading Light,Water Bottle,CCTV Security");
        bus2.setRating(4.7);

        Bus bus3 = new Bus();
        bus3.setOperatorName("VeloceWay Glider");
        bus3.setBusNumber("KA-05-VW-3310");
        bus3.setCoachType("BharatBenz Gliderz Business Class (2+1)");
        bus3.setTotalSeats(36);
        bus3.setAmenities("WiFi,Live GPS,Massage Recliner,Refreshments,Charging Port");
        bus3.setRating(4.8);

        busRepository.saveAll(List.of(bus1, bus2, bus3));

        // 3. Seed Route Schedules for Today & Tomorrow
        LocalDate today = LocalDate.now();
        RouteSchedule s1 = createSchedule(bus1, "Bengaluru", "Hyderabad",
                "Indiranagar - 100ft Road", "Gachibowli - ORR Junction",
                today.atTime(21, 30), today.plusDays(1).atTime(6, 45), 1499.0);

        RouteSchedule s2 = createSchedule(bus2, "Bengaluru", "Goa",
                "Majestic - Anand Rao Circle", "Panjim - Kadamba Terminal",
                today.atTime(20, 15), today.plusDays(1).atTime(7, 30), 1799.0);

        RouteSchedule s3 = createSchedule(bus3, "Bengaluru", "Chennai",
                "Electronic City - Phase 1", "Koyambedu - Omni Terminal",
                today.atTime(22, 45), today.plusDays(1).atTime(5, 30), 1099.0);

        RouteSchedule s4 = createSchedule(bus1, "Bengaluru", "Hyderabad",
                "Hebbal - Esteem Mall", "Hitech City - Cyber Towers",
                today.plusDays(1).atTime(22, 0), today.plusDays(2).atTime(7, 15), 1549.0);

        List<RouteSchedule> schedules = scheduleRepository.saveAll(List.of(s1, s2, s3, s4));

        // 4. Generate 36 Sleeper Seats (18 Lower + 18 Upper) per Schedule
        for (RouteSchedule schedule : schedules) {
            generateSeatsForSchedule(schedule);
        }

        logger.info("VeloceWay luxury fleet and 36-berth seat layouts seeded successfully.");
    }

    private RouteSchedule createSchedule(Bus bus, String src, String dest,
                                         String board, String drop,
                                         LocalDateTime dep, LocalDateTime arr, double fare) {
        RouteSchedule rs = new RouteSchedule();
        rs.setBus(bus);
        rs.setSourceCity(src);
        rs.setDestinationCity(dest);
        rs.setBoardingPoint(board);
        rs.setDroppingPoint(drop);
        rs.setDepartureTime(dep);
        rs.setArrivalTime(arr);
        rs.setBaseFare(fare);
        rs.setStatus("SCHEDULED");
        return rs;
    }

    private void generateSeatsForSchedule(RouteSchedule schedule) {
        List<Seat> seats = new ArrayList<>();
        String[] decks = {"LOWER", "UPPER"};

        for (String deck : decks) {
            String prefix = deck.equals("LOWER") ? "L" : "U";
            double deckDiscount = deck.equals("UPPER") ? -100.0 : 0.0;

            for (int i = 1; i <= 18; i++) {
                Seat seat = new Seat();
                seat.setSchedule(schedule);
                seat.setSeatNumber(prefix + i);
                seat.setDeck(deck);
                seat.setSeatType("SLEEPER");
                seat.setPrice(schedule.getBaseFare() + deckDiscount);

                // Pre-mark a couple of seats for realistic live UI state
                if (i == 3 || i == 11) {
                    seat.setStatus(Seat.SeatStatus.BOOKED);
                } else if (i == 5 && deck.equals("LOWER")) {
                    seat.setStatus(Seat.SeatStatus.LADIES_ONLY);
                } else {
                    seat.setStatus(Seat.SeatStatus.AVAILABLE);
                }
                seats.add(seat);
            }
        }
        seatRepository.saveAll(seats);
    }
}