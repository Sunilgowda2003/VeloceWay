package com.veloceway.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "bookings")
public class Booking {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String pnrNumber;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "schedule_id", nullable = false)
    private RouteSchedule schedule;

    @Column(nullable = false)
    private String bookedSeats;

    @Column(nullable = false)
    private String passengerNames;

    @Column(nullable = false)
    private Double totalAmount;

    @Column(nullable = false)
    private String bookingStatus = "CONFIRMED"; // CONFIRMED, BOARDED, CANCELLED

    private LocalDateTime bookedAt = LocalDateTime.now();

    private String selectedBoardingHub;
    private String selectedDroppingHub;
    private Integer passengerRating;
    private String reviewComment;

    private String promoCode;
    private Double discountAmount = 0.0;
    private Boolean boarded = false;
    private LocalDateTime checkedInAt;

    private String passengerGenders;
    private String addOnsSummary;
    private Double addOnsTotal = 0.0;
    private Boolean zeroCancellation = false;

    public Booking() {
    }

    public Long getId() {
    	return id; 
    	}
    public void setId(Long id) {
    	this.id = id; 
    	}

    public String getPnrNumber() {
    	return pnrNumber;
    	}
    public void setPnrNumber(String pnrNumber) { 
    	this.pnrNumber = pnrNumber; 
    	}

    public User getUser() {
    	return user;
    }
    public void setUser(User user) { 
    	this.user = user;
    }

    public RouteSchedule getSchedule() {
    	return schedule; 
    	}
    public void setSchedule(RouteSchedule schedule) {
    	this.schedule = schedule;
    	}

    public String getBookedSeats() {
    	return bookedSeats; 
    }
    public void setBookedSeats(String bookedSeats) { 
    	this.bookedSeats = bookedSeats; 
    	}

    public String getPassengerNames() { 
    	return passengerNames; }
    public void setPassengerNames(String passengerNames) { 
    	this.passengerNames = passengerNames; 
    	}

    public Double getTotalAmount() { 
    	return totalAmount; 
    	}
    public void setTotalAmount(Double totalAmount) {
    	this.totalAmount = totalAmount;
    	}

    public String getBookingStatus() {
    	return bookingStatus; 
    	}
    public void setBookingStatus(String bookingStatus) {
    	this.bookingStatus = bookingStatus; 
    	}

    public LocalDateTime getBookedAt() { 
    	return bookedAt;
    }
    public void setBookedAt(LocalDateTime bookedAt) {
    	this.bookedAt = bookedAt; 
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

    public Integer getPassengerRating() { 
    	return passengerRating;
    }
    public void setPassengerRating(Integer passengerRating) { 
    	this.passengerRating = passengerRating; 
    	}

    public String getReviewComment() {
    	return reviewComment;
    }
    public void setReviewComment(String reviewComment) {
    	this.reviewComment = reviewComment; 
    	}

    public String getPromoCode() { 
    	return promoCode;
    }
    public void setPromoCode(String promoCode) {
    	this.promoCode = promoCode; 
    	}

    public Double getDiscountAmount() {
    	return discountAmount; 
    	}
    public void setDiscountAmount(Double discountAmount) {
    	this.discountAmount = discountAmount; 
    	}

    public Boolean getBoarded() { 
    	return boarded; 
    	}
    public void setBoarded(Boolean boarded) { 
    	this.boarded = boarded; 
    	}

    public LocalDateTime getCheckedInAt() { 
    	return checkedInAt;
    	}
    public void setCheckedInAt(LocalDateTime checkedInAt) { 
    	this.checkedInAt = checkedInAt; 
    	}

    public String getPassengerGenders() { 
    	return passengerGenders;
    }
    public void setPassengerGenders(String passengerGenders) {
    	this.passengerGenders = passengerGenders; 
    	}

    public String getAddOnsSummary() { 
    	return addOnsSummary; 
    	}
    public void setAddOnsSummary(String addOnsSummary) { 
    	this.addOnsSummary = addOnsSummary;
    	}

    public Double getAddOnsTotal() { 
    	return addOnsTotal; 
    	}
    public void setAddOnsTotal(Double addOnsTotal) { 
    	this.addOnsTotal = addOnsTotal;
    	}

    public Boolean getZeroCancellation() { 
    	return zeroCancellation; 
    	}
    public void setZeroCancellation(Boolean zeroCancellation) {
    	this.zeroCancellation = zeroCancellation; 
    	}
}