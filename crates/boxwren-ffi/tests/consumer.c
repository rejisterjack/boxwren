#include "boxwren.h"
#include <assert.h>
#include <string.h>

int main(void) {
    void *engine = boxwren_engine_new();
    void *stop = boxwren_kill_new(engine);
    assert(engine && stop);
    const uint8_t code[] = "(module (func (export \"run\") (result i32) i32.const 4))";
    const char *req = "{\"entry\":\"run\"}";
    char *error = NULL;
    char *json = boxwren_execute_with(engine, code, sizeof code - 1, req, stop, &error);
    assert(json && !error && strstr(json, "\"return_value\": 4"));
    boxwren_string_free(json);
    assert(!boxwren_execute_with(engine, NULL, 1, req, stop, &error) && error);
    boxwren_string_free(error);
    boxwren_kill_free(stop);
    boxwren_engine_free(engine);
    return 0;
}
