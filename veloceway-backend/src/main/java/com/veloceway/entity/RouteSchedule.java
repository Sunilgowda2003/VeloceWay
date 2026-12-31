package com.veloceway.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "route_schedules")
public class RouteSchedule {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "bus_id", nullable = false)
    private Bus bus;

    @Column(nullable = false)
    private String sourceCity;

    @Column(nullable = false)
    private String destinationCity;

    @Column(nullable = false)
    private String boardingPoint;

    @Column(nullable = false)
    private String droppingPoint;

    @Column(nullable = false)
    private LocalDateTime departureTime;

    @Column(nullable = false)
    private LocalDateTime arrivalTime;

    @Column(nullable = false)
    private Double baseFare;

    @Column(nullable = false)
    private String status = "SCHEDULED"; // SCHEDULED, IN_TRANSIT, COMPLETED

    public RouteSchedule() {
    	
    }

    public Long getId() { 
    	return id;
    }
    public void setId(Long id) {
    	this.id = id; 
    }
    public Bus getBus() {
    	return bus;
    }
    public void setBus(Bus bus) { 
    	this.bus = bus;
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
    public LocalDateTime getDepartureTime() {
    	return departureTime; 
    	}
    public void setDepartureTime(LocalDateTime departureTime) {
    	this.departureTime = departureTime; 
    	}
    public LocalDateTime getArrivalTime() {
    	return arrivalTime; 
    	}
    public void setArrivalTime(LocalDateTime arrivalTime) {
    	this.arrivalTime = arrivalTime; 
    	}
    public Double getBaseFare() {
    	return baseFare; 
    	}
    public void setBaseFare(Double baseFare) {
    	this.baseFare = baseFare; 
    	}
    public String getStatus() { 
    	return status;
    }
    public void setStatus(String status) { this.status = status; }
}