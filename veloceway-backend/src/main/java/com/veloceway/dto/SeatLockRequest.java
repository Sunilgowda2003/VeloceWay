package com.veloceway.dto;

public class SeatLockRequest {
    private Long seatId;
    private String userEmail;
    private boolean lock; // true = lock seat, false = release seat

    public SeatLockRequest() {
    	
    }

    public Long getSeatId() {
    	return seatId; 
    	}
    public void setSeatId(Long seatId) {
    	this.seatId = seatId; 
    	}
    public String getUserEmail() {
    	return userEmail;
    	}
    public void setUserEmail(String userEmail) { 
    	this.userEmail = userEmail;
    	}
    public boolean isLock() {
    	return lock; 
    	}
    public void setLock(boolean lock) {
    	this.lock = lock; 
    	}
}