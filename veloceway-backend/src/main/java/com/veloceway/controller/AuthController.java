
package com.veloceway.controller;

import com.veloceway.config.JwtUtil;
import com.veloceway.dto.PasswordResetRequest;
import com.veloceway.service.PasswordResetService;
import com.veloceway.dto.AuthRequest;
import com.veloceway.dto.AuthUserResponse;
import com.veloceway.entity.User;
import com.veloceway.entity.WalletTransaction;
import com.veloceway.repository.UserRepository;
import com.veloceway.repository.WalletTransactionRepository;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final WalletTransactionRepository walletRepo;
    private final PasswordResetService passwordResetService;

    public AuthController(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtUtil jwtUtil,
            WalletTransactionRepository walletRepo,
            PasswordResetService passwordResetService) {

        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtil = jwtUtil;
        this.walletRepo = walletRepo;
        this.passwordResetService = passwordResetService;
    }

    // PASSENGER REGISTRATION
    @PostMapping("/register")
    @Transactional
    public AuthUserResponse register(@RequestBody AuthRequest req) {

        String email = req.getEmail().trim().toLowerCase();

        if (userRepository.findByEmail(email).isPresent()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "An account with this email already exists."
            );
        }

        User user = new User();

        user.setFullName(req.getFullName().trim());
        user.setEmail(email);
        user.setPhone(
                req.getPhone() != null
                        ? req.getPhone()
                        : "+91 9876543210"
        );

        user.setPassword(passwordEncoder.encode(req.getPassword()));
        user.setRole(User.Role.PASSENGER);
        user.setWalletBalance(1000.0);

        User saved = userRepository.save(user);

        walletRepo.save(
                new WalletTransaction(
                        saved.getEmail(),
                        "CREDIT",
                        1000.0,
                        1000.0,
                        "Welcome Sign-Up Bonus"
                )
        );

        String token = jwtUtil.generateToken(
                saved.getEmail(),
                saved.getRole().name()
        );

        return new AuthUserResponse(saved, token);
    }

    // PASSENGER LOGIN
    @PostMapping("/login")
    public AuthUserResponse login(@RequestBody AuthRequest req) {

        String email = req.getEmail().trim().toLowerCase();

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "Invalid email or password."
                ));

        if (!passwordEncoder.matches(
                req.getPassword(),
                user.getPassword())) {

            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Invalid email or password."
            );
        }

        String token = jwtUtil.generateToken(
                user.getEmail(),
                user.getRole().name()
        );

        return new AuthUserResponse(user, token);
    }

    // SECURE WALLET TOP-UP
    @PostMapping("/wallet/topup")
    @Transactional
    public AuthUserResponse topUpWallet(
            @RequestBody AuthRequest req,
            Authentication authentication) {

        if (req.getAmount() == null
                || !Double.isFinite(req.getAmount())
                || req.getAmount() <= 0) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Top-up amount must be greater than zero."
            );
        }

        // Identity comes from the authenticated JWT,
        // NOT from the email supplied by the frontend.
        String email = authentication.getName();

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Authenticated user not found."
                ));

        double amount = req.getAmount();

        user.setWalletBalance(user.getWalletBalance() + amount);

        User updated = userRepository.save(user);

        walletRepo.save(
                new WalletTransaction(
                        updated.getEmail(),
                        "CREDIT",
                        amount,
                        updated.getWalletBalance(),
                        "Instant Wallet Top-Up"
                )
        );

        String token = jwtUtil.generateToken(
                updated.getEmail(),
                updated.getRole().name()
        );

        return new AuthUserResponse(updated, token);
    }

    // SECURE WALLET TRANSACTION HISTORY
    @GetMapping("/wallet/history")
    public List<WalletTransaction> getWalletHistory(
            Authentication authentication) {

        // Always retrieve history using the authenticated identity.
        String email = authentication.getName();

        return walletRepo.findByUserEmailOrderByCreatedAtDesc(email);
    }
    
 // SEND PASSWORD RESET OTP
    @PostMapping("/forgot-password/send-otp")
    public java.util.Map<String, String> sendPasswordResetOtp(
            @RequestBody PasswordResetRequest request) {

        if (request.getEmail() == null
                || request.getEmail().isBlank()) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Email is required."
            );
        }

        passwordResetService.sendOtp(request.getEmail());

        return java.util.Map.of(
                "message",
                "If an account exists with this email, an OTP will be sent."
        );
    }


    // VERIFY OTP AND RESET PASSWORD
    @PostMapping("/forgot-password/reset")
    public java.util.Map<String, String> resetPassword(
            @RequestBody PasswordResetRequest request) {

        if (request.getEmail() == null
                || request.getEmail().isBlank()
                || request.getOtp() == null
                || request.getNewPassword() == null) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Email, OTP and new password are required."
            );
        }

        passwordResetService.resetPassword(
                request.getEmail(),
                request.getOtp(),
                request.getNewPassword()
        );

        return java.util.Map.of(
                "message",
                "Password reset successfully. You can now sign in."
        );
    }
}
