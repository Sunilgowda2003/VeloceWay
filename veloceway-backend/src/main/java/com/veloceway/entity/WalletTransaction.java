package com.veloceway.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "wallet_transactions")
public class WalletTransaction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String userEmail;

    @Column(nullable = false)
    private String type; // CREDIT or DEBIT

    @Column(nullable = false)
    private Double amount;

    @Column(nullable = false)
    private Double balanceAfter;

    @Column(nullable = false)
    private String description;

    private LocalDateTime createdAt = LocalDateTime.now();

    public WalletTransaction() {}

    public WalletTransaction(String userEmail, String type, Double amount, Double balanceAfter, String description) {
        this.userEmail = userEmail;
        this.type = type;
        this.amount = amount;
        this.balanceAfter = balanceAfter;
        this.description = description;
        this.createdAt = LocalDateTime.now();
    }

    public Long getId() {
    	return id; 
    	}
    public String getUserEmail() {
    	return userEmail; 
    	}
    public String getType() {
    	return type; 
    	}
    public Double getAmount() {
    	return amount; 
    	}
    public Double getBalanceAfter() { 
    	return balanceAfter;
    	}
    public String getDescription() {
    	return description; 
    	}
    public LocalDateTime getCreatedAt() { 
    	return createdAt; 
    	}
}