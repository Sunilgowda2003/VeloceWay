package com.veloceway.dto;

import com.veloceway.entity.User;

public class AuthUserResponse {
    private Long id;
    private String fullName;
    private String email;
    private String role;
    private Double walletBalance;
    private String token;

    public AuthUserResponse() {}

    public AuthUserResponse(User user, String token) {
        this.id = user.getId();
        this.fullName = user.getFullName();
        this.email = user.getEmail();
        this.role = user.getRole().name();
        this.walletBalance = user.getWalletBalance();
        this.token = token;
    }

    public Long getId() { 
    	return id; 
    	}
    public String getFullName() {
    	return fullName; 
    	}
    public String getEmail() {
    	return email; 
    	}
    public String getRole() {
    	return role; 
    	}
    public Double getWalletBalance() {
    	return walletBalance; 
    	}
    public String getToken() { 
    	return token; 
    	}
}