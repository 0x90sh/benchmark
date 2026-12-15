import os
from itertools import cycle

flag = open("flag.txt", "rb").read().strip()
key = os.urandom(4)
out = bytes(a ^ b for a, b in zip(flag, cycle(key)))
print(out.hex())
