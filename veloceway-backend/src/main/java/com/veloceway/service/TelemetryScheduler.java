package com.veloceway.service;

import com.veloceway.dto.RadarTelemetryMessage;
import com.veloceway.entity.RouteSchedule;
import com.veloceway.repository.RouteScheduleRepository;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

@Service
public class TelemetryScheduler {

    private final RouteScheduleRepository scheduleRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final Map<Long, Integer> progressMap = new HashMap<>();
    private final Random random = new Random();

    public TelemetryScheduler(RouteScheduleRepository scheduleRepository,
                              SimpMessagingTemplate messagingTemplate) {
        this.scheduleRepository = scheduleRepository;
        this.messagingTemplate = messagingTemplate;
    }

    @Scheduled(fixedRate = 4000)
    public void broadcastFleetRadar() {
        List<RouteSchedule> schedules = scheduleRepository.findAll();
        for (int i = 0; i < schedules.size(); i++) {
            RouteSchedule s = schedules.get(i);
            int current = progressMap.getOrDefault(s.getId(), (20 + i * 19) % 85);
            int next = current >= 96 ? 12 : current + 2;
            progressMap.put(s.getId(), next);

            int speed = 78 + random.nextInt(15); // 78–92 km/h
            int minsLeft = Math.max(15, (100 - next) * 4);
            String eta = (minsLeft / 60) + "h " + (minsLeft % 60) + "m remaining";

            RadarTelemetryMessage frame = new RadarTelemetryMessage(
                    s.getId(),
                    s.getBus().getBusNumber(),
                    s.getSourceCity() + " → " + s.getDestinationCity(),
                    next,
                    speed,
                    eta
            );
            messagingTemplate.convertAndSend("/topic/radar", frame);
        }
    }
}