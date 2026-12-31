package com.veloceway.dto;

import java.time.LocalDateTime;

public class ApiErrorResponse {
    private String timestamp;
    private int status;
    private String error;
    private String message;

    public ApiErrorResponse(int status, String error, String message) {
        this.timestamp = LocalDateTime.now().toString();
        this.status = status;
        this.error = error;
        this.message = message;
    }

    public String getTimestamp() { 
    	return timestamp;
    	}
    public int getStatus() { 
    	return status; 
    	}
    public String getError() {
    	return error; 
    	}
    public String getMessage() {
    	return message; 
    	}
}