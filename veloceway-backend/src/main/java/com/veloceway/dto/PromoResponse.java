package com.veloceway.dto;

public class PromoResponse {
    private String promoCode;
    private Double discountAmount;
    private Double finalAmount;
    private String message;

    public PromoResponse() {
    	
    }

    public PromoResponse(String promoCode, Double discountAmount, Double finalAmount, String message) {
        this.promoCode = promoCode;
        this.discountAmount = discountAmount;
        this.finalAmount = finalAmount;
        this.message = message;
    }

    public String getPromoCode() {
    	return promoCode; 
    	}
    public Double getDiscountAmount() {
    	return discountAmount; 
    	}
    public Double getFinalAmount() {
    	return finalAmount; 
    	}
    public String getMessage() { 
    	return message; 
    	}
}