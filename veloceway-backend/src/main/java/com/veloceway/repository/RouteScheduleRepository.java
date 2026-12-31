// RouteScheduleRepository.java
package com.veloceway.repository;
import com.veloceway.entity.RouteSchedule;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.LocalDateTime;
import java.util.List;

public interface RouteScheduleRepository extends JpaRepository<RouteSchedule, Long> {
	
    List<RouteSchedule> findBySourceCityIgnoreCaseAndDestinationCityIgnoreCaseAndDepartureTimeBetween(
        String sourceCity, String destinationCity, LocalDateTime startOfDay, LocalDateTime endOfDay
    );
}