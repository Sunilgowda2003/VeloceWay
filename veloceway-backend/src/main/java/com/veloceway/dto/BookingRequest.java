package com.veloceway.dto;

import java.util.List;

public class BookingRequest {
    private Long scheduleId;
    private String userEmail;
    private String passengerNames;
    private List<Long> seatIds;

    
    private String selectedBoardingHub;
    private String selectedDroppingHub;
    private Double hubFareMultiplier;
    
 // Add to com.veloceway.dto.BookingRequest
    private List<String> passengerGenders;
    private List<String> addOns; // e.g., ["INSURANCE", "ZERO_CANCEL", "MEAL"]

    public List<String> getPassengerGenders() { return passengerGenders; }
    public void setPassengerGenders(List<String> passengerGenders) { this.passengerGenders = passengerGenders; }

    public List<String> getAddOns() { return addOns; }
    public void setAddOns(List<String> addOns) { this.addOns = addOns; }
    public BookingRequest() {
    	
    }

    public Long getScheduleId() {
    	return scheduleId; 
    	}
    public void setScheduleId(Long scheduleId) { 
    	this.scheduleId = scheduleId;
    }
    public String getUserEmail() { 
    	return userEmail; 
    }
    public void setUserEmail(String userEmail) { 
    	this.userEmail = userEmail;
    }
    public String getPassengerNames() {
    	return passengerNames; 
    }
    public void setPassengerNames(String passengerNames) { 
    	this.passengerNames = passengerNames; 
    }
    public List<Long> getSeatIds() { 
    	return seatIds; 
    }
    public void setSeatIds(List<Long> seatIds) { 
    	this.seatIds = seatIds; 
    }
    
    private String promoCode;

    public String getPromoCode() { 
    	return promoCode; 
    	}
    public void setPromoCode(String promoCode) {
    	this.promoCode = promoCode; 
    }
    
    
    public String getSelectedBoardingHub() {
    	return selectedBoardingHub; 
    	}
    public void setSelectedBoardingHub(String selectedBoardingHub) {
    	this.selectedBoardingHub = selectedBoardingHub; 
    	}
    public String getSelectedDroppingHub() {
    	return selectedDroppingHub; 
    	}
    public void setSelectedDroppingHub(String selectedDroppingHub) {
    	this.selectedDroppingHub = selectedDroppingHub; 
    	}
    public Double getHubFareMultiplier() { 
    	return hubFareMultiplier;
    }
    public void setHubFareMultiplier(Double hubFareMultiplier) {
    	this.hubFareMultiplier = hubFareMultiplier; 
    	}
}