package com.veloceway.exception;

import com.veloceway.dto.ApiErrorResponse;
import org.springframework.http.HttpStatus;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public ApiErrorResponse handleConcurrencyConflict(ObjectOptimisticLockingFailureException ex) {
        return new ApiErrorResponse(
                409,
                "Seat Concurrency Conflict",
                "This seat was just selected or booked by another passenger. Please choose another berth."
        );
    }

    @ExceptionHandler(RuntimeException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse handleRuntimeException(RuntimeException ex) {
        String msg = (ex.getMessage() != null) ? ex.getMessage() : "Unexpected error occurred";
        return new ApiErrorResponse(400, "Request Failed", msg);
    }
}