#ifndef BOXWREN_H
#define BOXWREN_H
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* Keep engine and handle live through execution. Release every returned
 * report or error once with boxwren_string_free. Pass NULL for defaults. */
void *boxwren_engine_new(void);
void boxwren_engine_free(void *engine);
char *boxwren_execute(void *engine, const uint8_t *wasm, size_t wasm_len, const char *request_json, char **err_out);
char *boxwren_execute_with(void *engine, const uint8_t *wasm, size_t wasm_len, const char *request_json, void *kill, char **err_out);
void *boxwren_kill_new(void *engine);
void boxwren_kill(void *kill);
void boxwren_kill_free(void *kill);
void boxwren_string_free(char *s);
#ifdef __cplusplus
}
#endif
#endif
