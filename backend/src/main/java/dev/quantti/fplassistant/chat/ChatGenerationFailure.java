package dev.quantti.fplassistant.chat;

import com.google.genai.errors.ApiException;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.concurrent.TimeoutException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.reactive.function.client.WebClientResponseException;

/** Stable, safe error codes for the chat stream; never expose upstream messages. */
final class ChatGenerationFailure extends RuntimeException {

    ChatGenerationFailure(String code) {
        super(code);
    }

    static String codeOf(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof ChatGenerationFailure failure) {
                return failure.getMessage();
            }
            if (cause instanceof TimeoutException || cause instanceof SocketTimeoutException
                    || cause instanceof HttpTimeoutException) {
                return "provider_timeout";
            }
            int status = switch (cause) {
                case ApiException e -> e.code();
                case RestClientResponseException e -> e.getStatusCode().value();
                case WebClientResponseException e -> e.getStatusCode().value();
                default -> 0;
            };
            if (status == 429) {
                return "provider_rate_limit";
            }
            if (status == 408 || status == 504) {
                return "provider_timeout";
            }
            if (status >= 500 && status < 600) {
                return "provider_unavailable";
            }
            if (status >= 400 && status < 500) {
                return "provider_rejected";
            }
        }
        return "generation_failed";
    }
}
