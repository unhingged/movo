/* Says how much is free on the stage's disks. movo asks the system with statfs or statvfs, and this answers first for the folders it was told about.
   Without a C library of its own, so one file fits every Linux. */
typedef unsigned long u64;
struct fs { long type, bsize; u64 blocks, bfree, bavail, files, ffree; int id[2]; long namelen, frsize, flags, spare[4]; };
struct vfs { u64 bsize, frsize, blocks, bfree, bavail, files, ffree, favail, fsid, flag, namemax; int spare[6]; };

static struct { char path[128]; u64 free, total, was; } rooms[8];
/* How many bytes the files on this disk say they have. The stage counts them, because they take no real room */
static u64 (*used)(int);
void stage_used(u64 (*count)(int)) { used = count; }

static long ask(long n, long a, long b) {
#if defined(__aarch64__)
  register long x8 __asm__("x8") = n; register long x0 __asm__("x0") = a; register long x1 __asm__("x1") = b;
  __asm__ volatile("svc 0" : "+r"(x0) : "r"(x8), "r"(x1) : "memory");
  return x0;
#else
  long r;
  __asm__ volatile("syscall" : "=a"(r) : "a"(n), "D"(a), "S"(b) : "rcx", "r11", "memory");
  return r;
#endif
}

extern int *__errno_location(void);

void stage_room(int i, const char *path, u64 free, u64 total) {
  int n = 0;
  for (; path[n] && n < 127; n++) rooms[i].path[n] = path[n];
  rooms[i].path[n] = 0; rooms[i].free = free; rooms[i].total = total; rooms[i].was = n && used ? used(i) : 0;
}

static int read_fs(const char *path, struct fs *s) {
#if defined(__aarch64__)
  long r = ask(43, (long)path, (long)s);
#else
  long r = ask(137, (long)path, (long)s);
#endif
  if (r < 0) { *__errno_location() = (int)-r; return -1; }
  int best = -1, most = 0;
  for (int i = 0; i < 8; i++) {
    int n = 0;
    while (rooms[i].path[n] && rooms[i].path[n] == path[n]) n++;
    if (n > most && !rooms[i].path[n] && (!path[n] || path[n] == '/')) { best = i; most = n; }
  }
  if (best >= 0) {
    /* What came since then takes room, and what was deleted gives it back */
    u64 have = rooms[best].free + rooms[best].was, now = used ? used(best) : 0, left = have > now ? have - now : 0;
    if (left > rooms[best].total) left = rooms[best].total;
    s->blocks = rooms[best].total / (u64)s->bsize; s->bfree = s->bavail = left / (u64)s->bsize;
    s->type = 0xEF53; /* a plain disk, not memory */
  }
  return 0;
}

int statfs(const char *path, struct fs *s) { return read_fs(path, s); }
int statfs64(const char *path, struct fs *s) { return read_fs(path, s); }

int statvfs(const char *path, struct vfs *v) {
  struct fs s;
  if (read_fs(path, &s) < 0) return -1;
  v->bsize = s.bsize; v->frsize = s.frsize ? s.frsize : s.bsize; v->blocks = s.blocks; v->bfree = s.bfree; v->bavail = s.bavail; v->files = s.files; v->ffree = v->favail = s.ffree;
  v->fsid = (unsigned)s.id[0]; v->flag = 0; v->namemax = s.namelen;
  return 0;
}
int statvfs64(const char *path, struct vfs *v) { return statvfs(path, v); }
