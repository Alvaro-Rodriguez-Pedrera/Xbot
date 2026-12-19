import time

class MPU6050:
    def __init__(self, i2c, addr=0x68):
        self.i2c = i2c
        self.addr = addr
        self.i2c.writeto_mem(addr, 0x6B, b'\x00')  # wake up
        self._gyro_offset_z = 0

    def _read_raw(self, reg):
        data = self.i2c.readfrom_mem(self.addr, reg, 2)
        value = (data[0] << 8) | data[1]
        if value > 32767:
            value -= 65536
        return value

    def calibrate(self, samples=500):
        total = 0
        for _ in range(samples):
            total += self._read_raw(0x47) / 131.0
            time.sleep_ms(5)
        self._gyro_offset_z = total / samples

    @property
    def gyro(self):
        return Gyro(
            self._read_raw(0x43) / 131.0,
            self._read_raw(0x45) / 131.0,
            (self._read_raw(0x47) / 131.0) - self._gyro_offset_z
        )

    @property
    def accel(self):
        return Accel(
            self._read_raw(0x3B) / 16384.0,
            self._read_raw(0x3D) / 16384.0,
            self._read_raw(0x3F) / 16384.0
        )

class Gyro:
    def __init__(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

class Accel:
    def __init__(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z