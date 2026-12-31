package com.veloceway.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "seats")
public class Seat {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "schedule_id", nullable = false)
    private RouteSchedule schedule;

    @Column(nullable = false)
    private String seatNumber; // e.g., "L1", "L2", "U1", "U2"

    @Column(nullable = false)
    private String deck; // "LOWER" or "UPPER"

    @Column(nullable = false)
    private String seatType; // "SLEEPER" or "SEATER"

    @Column(nullable = false)
    private Double price;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private SeatStatus status = SeatStatus.AVAILABLE;

    private String lockedByUserEmail;
    private LocalDateTime lockExpiresAt;

    @Version
    private Long version; // Prevents concurrent double-booking

    public enum SeatStatus {
        AVAILABLE, LOCKED, BOOKED, LADIES_ONLY
    }

    public Seat() {
    	
    }

    public Long getId() { 
    	return id;
    }
    
    public void setId(Long id) { 
    	this.id = id;
    }
    
    public RouteSchedule getSchedule() { 
    	return schedule; 
    }
    
    public void setSchedule(RouteSchedule schedule) { 
    	this.schedule = schedule;
    }
    
    public String getSeatNumber() {
    	return seatNumber; 
    	}
    
    public void setSeatNumber(String seatNumber) { 
    	this.seatNumber = seatNumber;
    }
    
    public String getDeck() { 
    	return deck; 
    }
    
    public void setDeck(String deck) { 
    	this.deck = deck;
    }
    
    public String getSeatType() { 
    	return seatType; 
    }
    
    public void setSeatType(String seatType) { 
    	this.seatType = seatType;
    }
    
    public Double getPrice() {
    	return price; 
    }
    
    public void setPrice(Double price) {
    	this.price = price;
    }
    
    public SeatStatus getStatus() { 
    	return status;
    }
    
    public void setStatus(SeatStatus status) {
    	this.status = status; 
    }
    
    public String getLockedByUserEmail() { 
    	return lockedByUserEmail;
    }
    
    public void setLockedByUserEmail(String lockedByUserEmail) { 
    	this.lockedByUserEmail = lockedByUserEmail;
    }
    
    public LocalDateTime getLockExpiresAt() { 
    	return lockExpiresAt;
    }
    
    public void setLockExpiresAt(LocalDateTime lockExpiresAt) { 
    	this.lockExpiresAt = lockExpiresAt;
    }
    
    public Long getVersion() {
    	return version;
    }
    
    public void setVersion(Long version) {
    	this.version = version; 
    }
}