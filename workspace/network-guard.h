// Janus Linux pilot. Only accept incoming streams for the local UI. Children
// inherit the same filter across fork and exec, even when settings change.
#include <linux/audit.h>
#include <linux/netlink.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <sys/socket.h>
#include <netinet/in.h>

#if !defined(__x86_64__) || defined(__ILP32__)
#error Review the Janus network policy for this ABI before building.
#endif

#define LOAD(field) BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, field))
#define EQ(value, yes, no) BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, value, yes, no)
#define DENY BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | EPERM)
#define ALLOW BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW)
#define BLOCK(name) EQ(SYS_##name, 0, 1), DENY
#define UNAVAILABLE(name) EQ(SYS_##name, 0, 1), BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | ENOSYS)
#define NO_FAST_OPEN(name, index) EQ(SYS_##name, 0, 4), LOAD(args[index]), \
    BPF_JUMP(BPF_JMP | BPF_JSET | BPF_K, MSG_FASTOPEN, 0, 1), DENY, ALLOW

static void restrict_network(void) {
    struct sock_filter filter[] = {
        LOAD(arch), EQ(AUDIT_ARCH_X86_64, 1, 0),
        BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
        LOAD(nr),
        BPF_JUMP(BPF_JMP | BPF_JGE | BPF_K, 0x40000000, 0, 1), DENY, // x32
        UNAVAILABLE(io_uring_setup), UNAVAILABLE(io_uring_enter), UNAVAILABLE(io_uring_register),
#ifndef JANUS_CODEX
        BLOCK(connect),
#endif
        BLOCK(sendmmsg), BLOCK(pidfd_getfd), BLOCK(ptrace),
        NO_FAST_OPEN(sendmsg, 2), NO_FAST_OPEN(sendto, 3),
        EQ(SYS_socket, 1, 0), ALLOW,
        // Local interface enumeration (os.networkInterfaces), no IP transport.
        LOAD(args[0]), EQ(AF_NETLINK, 0, 4), LOAD(args[2]),
        EQ(NETLINK_ROUTE, 0, 1), ALLOW, DENY,
        EQ(AF_INET, 2, 0), EQ(AF_INET6, 1, 0), DENY,
        LOAD(args[1]), BPF_STMT(BPF_ALU | BPF_AND | BPF_K, 0xf),
        EQ(SOCK_STREAM, 1, 0), DENY,
        LOAD(args[2]), EQ(0, 1, 0), EQ(IPPROTO_TCP, 0, 1), ALLOW, DENY,
    };
    struct sock_fprog program = {
        .len = sizeof(filter) / sizeof(filter[0]), .filter = filter
    };
    // Only the launcher's stdio pipes/terminal may survive into this process.
    if (syscall(SYS_close_range, 3U, ~0U, 0) < 0 ||
        prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &program) < 0 ||
#ifndef JANUS_CODEX
        connect(-1, NULL, 0) != -1 || errno != EPERM ||
#endif
        socket(AF_INET, SOCK_DGRAM, 0) != -1 || errno != EPERM) {
        fputs("Janus network protection unavailable.\n", stderr);
        exit(125);
    }
}
