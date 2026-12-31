package com.veloceway.dto;

public class ScheduleCreateRequest {
    private String operatorName;
    private String busNumber;
    private String coachType;
    private String amenities;
    private String sourceCity;
    private String destinationCity;
    private String boardingPoint;
    private String droppingPoint;
    private String departureTime; // ISO format: "2026-11-22T22:00"
    private String arrivalTime;   // ISO format: "2026-11-23T06:30"
    private Double baseFare;

    public ScheduleCreateRequest() {
    	
    }

    public String getOperatorName() { 
    	return operatorName;
    	}
    public void setOperatorName(String operatorName) {
    	this.operatorName = operatorName;
    	}
    public String getBusNumber() {
    	return busNumber;
    	}
    public void setBusNumber(String busNumber) {
    	this.busNumber = busNumber; 
    	}
    public String getCoachType() {
    	return coachType; 
    	}
    public void setCoachType(String coachType) {
    	this.coachType = coachType; 
    	}
    public String getAmenities() { 
    	return amenities; 
    }
    public void setAmenities(String amenities) {
    	this.amenities = amenities; 
    	}
    public String getSourceCity() { 
    	return sourceCity;
    	}
    public void setSourceCity(String sourceCity) {
    	this.sourceCity = sourceCity; 
    	}
    public String getDestinationCity() {
    	return destinationCity; 
    	}
    public void setDestinationCity(String destinationCity) {
    	this.destinationCity = destinationCity; 
    	}
    public String getBoardingPoint() { 
    	return boardingPoint;
    }
    public void setBoardingPoint(String boardingPoint) {
    	this.boardingPoint = boardingPoint; 
    	}
    public String getDroppingPoint() { 
    	return droppingPoint; 
    	}
    public void setDroppingPoint(String droppingPoint) {
    	this.droppingPoint = droppingPoint; 
    	}
    public String getDepartureTime() {
    	return departureTime; 
    	}
    public void setDepartureTime(String departureTime) {
    	this.departureTime = departureTime;
    	}
    public String getArrivalTime() {
    	return arrivalTime;
    	}
    public void setArrivalTime(String arrivalTime) { 
    	this.arrivalTime = arrivalTime; 
    	}
    public Double getBaseFare() {
    	return baseFare; 
    	}
    public void setBaseFare(Double baseFare) { 
    	this.baseFare = baseFare; 
    	}
}