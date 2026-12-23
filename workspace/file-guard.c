// Janus, Linux x86-64. Restrict the process tree before executing T3.
// No setuid, daemon, or global changes. Fail closed if a required rule fails.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/landlock.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>
#include "network-guard.h"

static const uint64_t read_file = LANDLOCK_ACCESS_FS_READ_FILE;
static const uint64_t read_tree = LANDLOCK_ACCESS_FS_READ_FILE |
    LANDLOCK_ACCESS_FS_READ_DIR | LANDLOCK_ACCESS_FS_EXECUTE;
static const uint64_t write_file = LANDLOCK_ACCESS_FS_WRITE_FILE |
    LANDLOCK_ACCESS_FS_TRUNCATE;
static const uint64_t change_tree = LANDLOCK_ACCESS_FS_REMOVE_DIR |
    LANDLOCK_ACCESS_FS_REMOVE_FILE | LANDLOCK_ACCESS_FS_MAKE_DIR |
    LANDLOCK_ACCESS_FS_MAKE_REG | LANDLOCK_ACCESS_FS_MAKE_SOCK |
    LANDLOCK_ACCESS_FS_MAKE_FIFO | LANDLOCK_ACCESS_FS_MAKE_SYM |
    LANDLOCK_ACCESS_FS_REFER;

static void fail(void) {
    perror("Janus file protection unavailable");
    exit(125);
}

static void allow(int rules, const char *path, uint64_t rights, int optional) {
    int flags = O_PATH | O_CLOEXEC;
    if (rights == read_file || (rights & change_tree)) flags |= O_NOFOLLOW;
    int fd = open(path, flags);
    if (fd < 0 && optional && errno == ENOENT) return;
    if (fd < 0) fail();
    struct stat st;
    if (fstat(fd, &st) < 0) fail();
    if ((rights == read_file && !S_ISREG(st.st_mode)) ||
        ((rights & change_tree) && !S_ISDIR(st.st_mode))) {
        errno = EINVAL;
        fail();
    }
    if (!S_ISDIR(st.st_mode))
        rights &= read_file | write_file | LANDLOCK_ACCESS_FS_EXECUTE;
    struct landlock_path_beneath_attr rule = {
        .allowed_access = rights, .parent_fd = fd
    };
    if (syscall(SYS_landlock_add_rule, rules, LANDLOCK_RULE_PATH_BENEATH,
                &rule, 0) < 0) fail();
    close(fd);
}

int main(int argc, char **argv) {
    int abi = syscall(SYS_landlock_create_ruleset, NULL, 0,
                      LANDLOCK_CREATE_RULESET_VERSION);
    if (abi < 3) {
        fputs("Janus needs Linux Landlock ABI 3 or newer.\n", stderr);
        return 125;
    }
    const struct landlock_ruleset_attr policy = {
        .handled_access_fs = read_tree | write_file | change_tree |
            LANDLOCK_ACCESS_FS_MAKE_BLOCK | LANDLOCK_ACCESS_FS_MAKE_CHAR,
#ifdef JANUS_CODEX
        .handled_access_net = LANDLOCK_ACCESS_NET_CONNECT_TCP,
#endif
    };
    int rules = syscall(SYS_landlock_create_ruleset, &policy, sizeof(policy), 0);
    if (rules < 0) fail();

#ifdef JANUS_CODEX
    // The systemd unit confines addresses to 127.0.0.1. Only the proxy port
    // is reachable, including from children and integrated terminals.
    const struct landlock_net_port_attr proxy = {
        .allowed_access = LANDLOCK_ACCESS_NET_CONNECT_TCP, .port = 18081
    };
    if (abi < 4 || syscall(SYS_landlock_add_rule, rules, LANDLOCK_RULE_NET_PORT,
                           &proxy, 0) < 0) fail();
    int probe = argc == 2 && !strcmp(argv[1], "--probe-codex-v1");
#else
    int probe = argc == 2 && !strcmp(argv[1], "--probe-offline-v1");
#endif
    if (!probe) {
        // Paths are supplied by the local launcher only, never by HTTP clients.
        if (argc < 8) return 125;
        allow(rules, argv[1], read_tree | write_file | change_tree, 0); // profile
        allow(rules, argv[2], read_tree, 0); // pinned T3 distribution
        allow(rules, argv[3], read_tree, 0); // Codex packages
        allow(rules, argv[4], read_tree, 0); // Node binary
        // Node's bundled module resolver checks these exact parent manifests.
        allow(rules, argv[5], read_file, 0);
        allow(rules, argv[6], read_file, 1);
    }
    allow(rules, "/usr", read_tree, 0);
    const char *system_paths[] = {
        "/bin", "/lib", "/lib64", "/etc/ld.so.cache", "/etc/localtime",
        "/etc/os-release", "/etc/nsswitch.conf", "/etc/passwd", "/etc/group",
        "/etc/hosts", "/etc/resolv.conf", "/etc/gai.conf", "/etc/ssl/certs",
        "/etc/ssl/openssl.cnf",
        // T3 verifies each dynamically assigned child PID via /proc/<pid>/stat.
        "/proc", "/sys/devices/system/cpu",
        "/dev/urandom", "/dev/random", NULL
    };
    for (int i = 0; system_paths[i]; ++i) allow(rules, system_paths[i], read_tree, 1);
    allow(rules, "/dev/null", read_file | write_file, 0);
    allow(rules, "/dev/tty", read_file | write_file, 1);
    // Integrated terminals open a dynamically allocated PTY after launch.
    allow(rules, "/dev/ptmx", read_file | write_file, 0);
    allow(rules, "/dev/pts", read_file | write_file, 0);

    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) < 0 ||
        syscall(SYS_landlock_restrict_self, rules, 0) < 0) fail();
    close(rules);
    restrict_network();
    if (probe) return 0;
    execv(argv[7], &argv[7]);
    fail();
}
