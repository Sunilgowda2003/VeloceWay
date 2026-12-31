package com.veloceway.dto;

public class PromoRequest {
    private String promoCode;
    private Double originalAmount;

    public PromoRequest() {
    	
    }

    public String getPromoCode() {
    	return promoCode;
    	}
    public void setPromoCode(String promoCode) {
    	this.promoCode = promoCode;
    	}
    public Double getOriginalAmount() { 
    	return originalAmount; 
    	}
    public void setOriginalAmount(Double originalAmount) { 
    	this.originalAmount = originalAmount; 
    	}
}