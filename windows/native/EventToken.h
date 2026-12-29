// EventToken.h — setara dengan header yang dipakai WebView2 SDK (struktur token langganan event).
#pragma once
#ifdef __cplusplus
extern "C" {
#endif
typedef struct EventRegistrationToken {
#ifdef __cplusplus
    EventRegistrationToken() : value(0) {}
#endif
    INT64 value;
} EventRegistrationToken;
#ifdef __cplusplus
}
#endif
