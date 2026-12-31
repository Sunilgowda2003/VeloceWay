
package com.veloceway.repository;

import com.veloceway.entity.Booking;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;



import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;

public interface BookingRepository extends JpaRepository<Booking, Long> {

    List<Booking> findByUserIdOrderByBookedAtDesc(Long userId);

    List<Booking> findByUser_EmailIgnoreCaseOrderByBookedAtDesc(String email);

    Optional<Booking> findByPnrNumber(String pnrNumber);

    List<Booking> findByScheduleIdOrderByBookedAtDesc(Long scheduleId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.id = :bookingId")
    Optional<Booking> findByIdForUpdate(@Param("bookingId") Long bookingId);
    
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.pnrNumber = :pnrNumber")
    Optional<Booking> findByPnrNumberForUpdate(
            @Param("pnrNumber") String pnrNumber
    );
}
