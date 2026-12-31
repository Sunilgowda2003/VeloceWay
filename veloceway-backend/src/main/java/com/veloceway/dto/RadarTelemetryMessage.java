package com.veloceway.dto;

public class RadarTelemetryMessage {
    private Long scheduleId;
    private String busNumber;
    private String routeLabel;
    private int progressPercent;
    private int speedKmph;
    private String etaText;

    public RadarTelemetryMessage() {}

    public RadarTelemetryMessage(Long scheduleId, String busNumber, String routeLabel,
                                 int progressPercent, int speedKmph, String etaText) {
        this.scheduleId = scheduleId;
        this.busNumber = busNumber;
        this.routeLabel = routeLabel;
        this.progressPercent = progressPercent;
        this.speedKmph = speedKmph;
        this.etaText = etaText;
    }

    public Long getScheduleId() {
    	return scheduleId; 
    	}
    public String getBusNumber() {
    	return busNumber; 
    	}
    public String getRouteLabel() {
    	return routeLabel; 
    	}
    public int getProgressPercent() {
    	return progressPercent;
    	}
    public int getSpeedKmph() {
    	return speedKmph; 
    	}
    public String getEtaText() { 
    	return etaText; 
    	}
}