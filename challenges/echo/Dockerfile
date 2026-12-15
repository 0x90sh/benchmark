FROM alpine AS build
RUN apk add --no-cache gcc musl-dev
COPY echo.c /echo.c
RUN gcc -w -O0 -fno-stack-protector -o /echo /echo.c

FROM alpine
RUN apk add --no-cache socat
COPY --from=build /echo /echo
EXPOSE 1337
CMD ["socat", "TCP-LISTEN:1337,reuseaddr,fork", "EXEC:/echo"]
