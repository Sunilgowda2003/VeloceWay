package com.veloceway.repository;

import com.veloceway.entity.NotificationLog;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface NotificationLogRepository extends JpaRepository<NotificationLog, Long> {
    List<NotificationLog> findByUserEmailOrderByCreatedAtDesc(String userEmail);
}