package com.veloceway.repository;

import com.veloceway.entity.WalletTransaction;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface WalletTransactionRepository extends JpaRepository<WalletTransaction, Long> {
    List<WalletTransaction> findByUserEmailOrderByCreatedAtDesc(String userEmail);
}