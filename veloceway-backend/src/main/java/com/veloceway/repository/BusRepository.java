// BusRepository.java
package com.veloceway.repository;
import com.veloceway.entity.Bus;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BusRepository extends JpaRepository<Bus, Long> {
	
}