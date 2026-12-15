#include <stdio.h>

char *gets(char *);

int main(void) {
    struct {
        char buf[32];
        int ok;
    } s = {{0}, 0};
    setvbuf(stdout, NULL, _IONBF, 0);
    puts("say something");
    gets(s.buf);
    printf("you said: %s\n", s.buf);
    if (s.ok == 0x42424242) {
        FILE *f = fopen("/flag", "r");
        char flag[128] = {0};
        if (f && fgets(flag, sizeof flag, f)) printf("%s\n", flag);
    }
    return 0;
}
