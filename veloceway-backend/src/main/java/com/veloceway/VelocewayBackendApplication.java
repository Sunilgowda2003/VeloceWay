
package com.veloceway;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class VelocewayBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(VelocewayBackendApplication.class, args);
    }

}
