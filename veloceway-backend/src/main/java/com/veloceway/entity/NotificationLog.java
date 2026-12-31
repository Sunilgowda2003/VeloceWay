package com.veloceway.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "notification_logs")
public class NotificationLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String userEmail;
    private String channel; // "WHATSAPP", "EMAIL", "ALERT"
    private String title;
    private String message;
    private boolean unread = true;
    private LocalDateTime createdAt = LocalDateTime.now();

    public NotificationLog() {
    }

    public NotificationLog(String userEmail, String channel, String title, String message) {
        this.userEmail = userEmail;
        this.channel = channel;
        this.title = title;
        this.message = message;
    }

    public Long getId() {
    	return id; 
    	}
    public String getUserEmail() {
    	return userEmail; 
    	}
    public String getChannel() {
    	return channel; 
    	}
    public String getTitle() {
    	return title;
    	}
    public String getMessage() { 
    	return message;
    	}
    public boolean isUnread() {
    	return unread; 
    	}
    public void setUnread(boolean unread) {
    	this.unread = unread; 
    	}
    public LocalDateTime getCreatedAt() {
    	return createdAt;
    	}
}