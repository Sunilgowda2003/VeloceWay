
package com.veloceway.config;

import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter) {
        this.jwtAuthFilter = jwtAuthFilter;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {

        CorsConfiguration config = new CorsConfiguration();

        // Allow only the local frontend
        config.setAllowedOrigins(List.of(
                "http://localhost:5500",
                "http://127.0.0.1:5500"
        ));

        config.setAllowedMethods(List.of(
                "GET", "POST", "PUT", "DELETE", "OPTIONS"
        ));

        config.setAllowedHeaders(List.of(
                "Authorization",
                "Content-Type"
        ));

        // JWT is passed through the Authorization header.
        config.setAllowCredentials(true);

        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source =
                new UrlBasedCorsConfigurationSource();

        source.registerCorsConfiguration("/**", config);

        return source;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http) throws Exception {

        http
            .csrf(csrf -> csrf.disable())

            .sessionManagement(session -> session
                    .sessionCreationPolicy(SessionCreationPolicy.STATELESS)
            )

            .cors(cors -> cors
                    .configurationSource(corsConfigurationSource())
            )
            
            .exceptionHandling(exception -> exception
            	    .authenticationEntryPoint(
            	        new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)
            	    )
            	)

            .authorizeHttpRequests(auth -> auth

                    // Allow CORS preflight requests
                    .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()

                    // Public authentication endpoints
                    .requestMatchers(
                            HttpMethod.POST,
                            "/api/auth/register",
                            "/api/auth/login",
                            "/api/auth/forgot-password/send-otp",
                            "/api/auth/forgot-password/reset"
                    ).permitAll()

                    // Public bus schedule browsing
                    .requestMatchers(
                            HttpMethod.GET,
                            "/api/schedules",
                            "/api/schedules/**"
                    ).permitAll()

                    // WebSocket endpoint
                    .requestMatchers("/ws-veloceway/**").permitAll()

                    // Administrator-only endpoints
                    .requestMatchers("/api/admin/**").hasRole("ADMIN")
                    
                 // Only administrators and operators can check in passengers
                    .requestMatchers(
                            HttpMethod.POST,
                            "/api/bookings/checkin/**"
                    ).hasAnyRole("ADMIN", "OPERATOR")
                    
                 // Only administrators can view all bookings
                    .requestMatchers(HttpMethod.GET, "/api/bookings")
                    .hasAnyRole("ADMIN", "OPERATOR")

                    // Wallet operations require authentication
                    .requestMatchers("/api/auth/wallet/**").authenticated()

                    // Reject other authentication endpoints by default
                    .requestMatchers("/api/auth/**").denyAll()

                    // All remaining endpoints require authentication
                    .anyRequest().authenticated()
            )

            .addFilterBefore(
                    jwtAuthFilter,
                    UsernamePasswordAuthenticationFilter.class
            );

        return http.build();
    }
}
