package com.veloceway.dto;

public class SeatEventMessage {
    private Long seatId;
    private String seatNumber;
    private String status;
    private String lockedByUserEmail;

    public SeatEventMessage() {}

    public SeatEventMessage(Long seatId, String seatNumber, String status, String lockedByUserEmail) {
        this.seatId = seatId;
        this.seatNumber = seatNumber;
        this.status = status;
        this.lockedByUserEmail = lockedByUserEmail;
    }

    public Long getSeatId() {
    	return seatId; 
    }
    public void setSeatId(Long seatId) { 
    	this.seatId = seatId; 
    }
    public String getSeatNumber() {
    	return seatNumber; 
    }
    public void setSeatNumber(String seatNumber) {
    	this.seatNumber = seatNumber; 
    }
    public String getStatus() {
    	return status;
    }
    public void setStatus(String status) {
    	this.status = status; 
    }
    public String getLockedByUserEmail() {
    	return lockedByUserEmail;
    }
    public void setLockedByUserEmail(String lockedByUserEmail) { 
    	
    	this.lockedByUserEmail = lockedByUserEmail;
    }
}