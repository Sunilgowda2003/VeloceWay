
package com.veloceway.service;

import com.veloceway.entity.User;
import com.veloceway.repository.UserRepository;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class PasswordResetService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;

    private final SecureRandom secureRandom = new SecureRandom();

    private final ConcurrentHashMap<String, OtpRecord> otpStorage =
            new ConcurrentHashMap<>();

    private static final long OTP_EXPIRY_SECONDS = 300;

    public PasswordResetService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            EmailService emailService) {

        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
    }

    // Generate and send OTP
    public void sendOtp(String email) {

        String normalizedEmail = email.trim().toLowerCase();

        // Do not reveal whether an account exists.
        if (userRepository.findByEmail(normalizedEmail).isEmpty()) {
            return;
        }

        String otp = String.format(
                Locale.ROOT,
                "%06d",
                secureRandom.nextInt(1_000_000)
        );

        String otpHash = hashOtp(otp);

        Instant expiryTime = Instant.now()
                .plusSeconds(OTP_EXPIRY_SECONDS);

        otpStorage.put(
                normalizedEmail,
                new OtpRecord(otpHash, expiryTime)
        );

        try {
            emailService.sendPasswordResetOtp(
                    normalizedEmail,
                    otp
            );
        } catch (RuntimeException ex) {
            otpStorage.remove(normalizedEmail);
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Unable to send OTP email. Please try again."
            );
        }
    }

    // Verify OTP and update password
    @Transactional
    public void resetPassword(
            String email,
            String otp,
            String newPassword) {

        String normalizedEmail = email.trim().toLowerCase();

        if (otp == null || !otp.matches("\\d{6}")) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid OTP."
            );
        }

        if (newPassword == null || newPassword.length() < 6) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Password must contain at least 6 characters."
            );
        }

        OtpRecord record = otpStorage.get(normalizedEmail);

        if (record == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "OTP not found. Please request a new OTP."
            );
        }

        if (Instant.now().isAfter(record.expiryTime())) {
            otpStorage.remove(normalizedEmail, record);

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "OTP has expired. Please request a new OTP."
            );
        }

        String enteredOtpHash = hashOtp(otp);

        if (!MessageDigest.isEqual(
                record.otpHash().getBytes(StandardCharsets.UTF_8),
                enteredOtpHash.getBytes(StandardCharsets.UTF_8))) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Incorrect OTP."
            );
        }

        User user = userRepository.findByEmailForUpdate(normalizedEmail)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "User account not found."
                ));

        user.setPassword(passwordEncoder.encode(newPassword));

        userRepository.save(user);

        // OTP can only be used once.
        otpStorage.remove(normalizedEmail, record);
    }

    private String hashOtp(String otp) {

        try {
            MessageDigest digest =
                    MessageDigest.getInstance("SHA-256");

            return HexFormat.of().formatHex(
                    digest.digest(otp.getBytes(StandardCharsets.UTF_8))
            );

        } catch (Exception ex) {
            throw new IllegalStateException(
                    "Unable to process OTP.",
                    ex
            );
        }
    }

    private record OtpRecord(
            String otpHash,
            Instant expiryTime
    ) {}
}
