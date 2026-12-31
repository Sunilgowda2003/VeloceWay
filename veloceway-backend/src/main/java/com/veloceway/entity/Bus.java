package com.veloceway.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "buses")
public class Bus {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String operatorName; // e.g., "VeloceWay Prime"

    @Column(nullable = false, unique = true)
    private String busNumber; // e.g., "KA-01-VW-9600"

    @Column(nullable = false)
    private String coachType; // e.g., "Volvo 9600 Multi-Axle A/C Sleeper (2+1)"

    @Column(nullable = false)
    private Integer totalSeats; // e.g., 36

    @Column(length = 500)
    private String amenities; // Comma-separated: "WiFi,Live GPS,Reading Light,Blanket,Charging Port"

    private Double rating = 4.8;

    public Bus() {
    	
    }

    public Long getId() { 
    	return id;
    }
    
    
    public void setId(Long id) {
    	this.id = id; 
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
    	this.coachType = coachType; }
    
    public Integer getTotalSeats() {
    	return totalSeats; }
    
    public void setTotalSeats(Integer totalSeats) {
    	this.totalSeats = totalSeats; 
    }
    
    public String getAmenities() { 
    	return amenities;
    }
    
    public void setAmenities(String amenities) { 
    	this.amenities = amenities; 
    }
    
    public Double getRating() {
    	return rating; 
    }
    
    public void setRating(Double rating) {
    	this.rating = rating; 
    }
}