from machine import Pin, PWM, ADC, SoftI2C, Encoder
from hcsr04 import HCSR04
from mpu6050 import MPU6050
import time
import uasyncio
import operator
 
# --------------------
# Pins declaration
# --------------------
 
led_pin = PWM(Pin(45), freq=1000, duty=0)    
button_pin = Pin(47, Pin.IN, Pin.PULL_UP)  
distance_pin = HCSR04(trigger_pin=40, echo_pin=41)
buzzer_pin = PWM(Pin(42), freq=440, duty=0)  
i2c = SoftI2C(scl=Pin(38), sda=Pin(39))
mpu = MPU6050(i2c)
left_motor_pin1 = Pin(9, Pin.OUT)
left_motor_pin2 = Pin(10, Pin.OUT)
left_motor_PWM = PWM(Pin(21), freq=1000, duty=0)
right_motor_pin1 = Pin(7, Pin.OUT)
right_motor_pin2 = Pin(8, Pin.OUT)
right_motor_PWM = PWM(Pin(46), freq=1000, duty=0)
# --------------------
# Variables
# --------------------
 
Value_ang = 0
Value = None
Total_angle = 0
P_pin = {}
Motor_L_correction = 1.0
Motor_R_correction = 1.0
Kp = 2.0
Kd = 1.0
PID_task = None
 
# --------------------
# Encoders
# --------------------

DEG_PER_COUNT = 360 / 1980

left_enc = Encoder(0, Pin(16, Pin.IN), Pin(15, Pin.IN), phases=4, filter_ns=10000)
right_enc = Encoder(1, Pin(18, Pin.IN), Pin(17, Pin.IN), phases=4, filter_ns=10000)

def Left_encoder():
    return left_enc.value() * DEG_PER_COUNT

def Right_encoder():
    return right_enc.value() * DEG_PER_COUNT

def Reset_encoder(side):
    if side == "left" or side == "both":
        left_enc.value(0)
    if side == "right" or side == "both":
        right_enc.value(0)
 
async def Advance_PID(speed):
    MleftG0 = Right_encoder()
    MrightG0 = Left_encoder()
    error_anterior = 0
    Time0 = time.ticks_ms()
    while True:
        error = (MleftG0 - Right_encoder()) - (MrightG0 - Left_encoder())
 
        Timef = time.ticks_ms()
        dt = time.ticks_diff(Timef, Time0) / 1000
        derivada = (error - error_anterior) / dt if dt > 0 else 0
 
        correction = int(error * Kp + derivada * Kd)
        if speed < 0:
            correction = -correction
        left_motor_PWM.duty(max(0, min(700, int((abs(speed) * 0.7 * Motor_L_correction) - correction))))
        right_motor_PWM.duty(max(0, min(700, int((abs(speed) * 0.7 * Motor_R_correction) + correction))))
 
        error_anterior = error
        Time0 = Timef
        await uasyncio.sleep_ms(10)
 
# --------------------
# Sensors
# --------------------
 
def Button():
    global Value
    Value = button_pin.value()
    return Value
 
def Distance():
    global Value
    Value = distance_pin.distance_cm()
    return Value
 
def Gyro_z():
    global Value_ang
    Value_ang = mpu.gyro.z
    return Value_ang
 
def Gyroscope():
    global Value
    Value = Total_angle
    return Value
    
# --------------------
# Angle
# --------------------
 
async def Read_angle():
    global Total_angle
    Time0 = time.ticks_ms()
    while True:
        Gyro_z()
        Timef = time.ticks_ms()
        dt = time.ticks_diff(Timef, Time0) / 1000
        if abs(Value_ang) > 0.5:
            Total_angle -= Value_ang * dt
        Time0 = Timef
        await uasyncio.sleep_ms(5)
 
def Reset_angle():
    global Total_angle
    mpu.calibrate()
    Total_angle = 0
 
# --------------------
# LED
# --------------------
 
async def Led(val, ms):
    led_pin.duty(val)
    await uasyncio.sleep_ms(int(ms))
    led_pin.duty(0)
 
# -------------------
# Buzzer
# -------------------
 
async def Buzzer(freq, ms):
    buzzer_pin.freq(freq)
    buzzer_pin.duty(1000)  
    await uasyncio.sleep_ms(int(ms))
    buzzer_pin.duty(0)
 
# --------------------
# Wait Until
# --------------------
 
operators = {
    '==': operator.eq,
    '!=': operator.ne,
    '>':  operator.gt,
    '>=': operator.ge,
    '<':  operator.lt,
    '<=': operator.le
}

async def Wait_until(sensor, op_str, condition):
    op = operators.get(op_str)
    while not op(sensor(), condition):
        await uasyncio.sleep_ms(10)
        
# --------------------
# Movement
# --------------------
 
async def Turn_with_angle(speed, angle, inertia):
    global PID_task
    if PID_task:
        PID_task.cancel()
        PID_task = None
    global Total_angle
    if angle < Total_angle:
        Turn_left(speed)
        while angle < Total_angle:
            await uasyncio.sleep_ms(5)
    elif angle > Total_angle:
        Turn_right(speed)
        while angle > Total_angle:
            await uasyncio.sleep_ms(5)
    else:
        pass
    Stop_motors(inertia)
 
async def Advance(speed):
    global PID_task
    if PID_task:
        PID_task.cancel()
        PID_task = None
    if speed > 0:
        if speed > 1023:
            speed = 1023
        left_motor_pin1.value(1)
        left_motor_pin2.value(0)
        right_motor_pin1.value(1)
        right_motor_pin2.value(0)
        if speed > 300:
            acc = 300
            while acc < speed:
                left_motor_PWM.duty(int(acc * 0.7 * Motor_L_correction))
                right_motor_PWM.duty(int(acc * 0.7 * Motor_R_correction))
                await uasyncio.sleep_ms(50)
                acc += 51
        left_motor_PWM.duty(int(speed * 0.7 * Motor_L_correction))
        right_motor_PWM.duty(int(speed * 0.7 * Motor_R_correction))
    elif speed < 0:
        if speed < -1023:
            speed = -1023
        left_motor_pin1.value(0)
        left_motor_pin2.value(1)
        right_motor_pin1.value(0)
        right_motor_pin2.value(1)
        if speed < -300:
            acc = -300
            while acc > speed:
                left_motor_PWM.duty(int(abs(acc) * 0.7 * Motor_L_correction))
                right_motor_PWM.duty(int(abs(acc) * 0.7 * Motor_R_correction))
                await uasyncio.sleep_ms(50)
                acc -= 51
        left_motor_PWM.duty(int(abs(speed) * 0.7 * Motor_L_correction))
        right_motor_PWM.duty(int(abs(speed) * 0.7 * Motor_R_correction))
    PID_task = uasyncio.create_task(Advance_PID(speed))
 
def Stop_motors(inertia):
    global PID_task
    if PID_task:
        PID_task.cancel()
        PID_task = None
    if inertia == True:
        left_motor_PWM.duty(1023)
        right_motor_PWM.duty(1023)
        left_motor_pin1.value(1)
        left_motor_pin2.value(1)
        right_motor_pin1.value(1)
        right_motor_pin2.value(1)
    elif inertia == False:
        left_motor_PWM.duty(0)
        right_motor_PWM.duty(0)
        left_motor_pin1.value(0)
        left_motor_pin2.value(0)
        right_motor_pin1.value(0)
        right_motor_pin2.value(0)
 
def Turn_left(speed):
    global PID_task
    if PID_task:
        PID_task.cancel()
        PID_task = None
    left_motor_PWM.duty(0)
    left_motor_pin1.value(0)
    left_motor_pin2.value(0)
    right_motor_PWM.duty(0)
    right_motor_pin1.value(0)
    right_motor_pin2.value(0)
    if speed > 0:
        if speed > 1023:
            speed = 1023
        right_motor_PWM.duty(int(speed * 0.7 * Motor_R_correction))
        right_motor_pin1.value(1)
        right_motor_pin2.value(0)
    elif speed < 0:
        if speed < -1023:
            speed = -1023
        right_motor_PWM.duty(int(abs(speed * 0.7 * Motor_R_correction)))
        right_motor_pin1.value(0)
        right_motor_pin2.value(1)
 
def Turn_right(speed):
    global PID_task
    if PID_task:
        PID_task.cancel()
        PID_task = None
    left_motor_PWM.duty(0)
    left_motor_pin1.value(0)
    left_motor_pin2.value(0)
    right_motor_PWM.duty(0)
    right_motor_pin1.value(0)
    right_motor_pin2.value(0)
    if speed > 0:
        if speed > 1023:
            speed = 1023
        left_motor_PWM.duty(int(speed * 0.7 * Motor_L_correction))
        left_motor_pin1.value(1)
        left_motor_pin2.value(0)
    elif speed < 0:
        if speed < -1023:
            speed = -1023
        left_motor_PWM.duty(int(abs(speed * 0.7 * Motor_L_correction)))
        left_motor_pin1.value(0)
        left_motor_pin2.value(1)
 
async def Advance_cm(speed, cm, inertia):
    cm0 = Left_encoder() * 0.0576
    await Advance(speed)
    if cm > 0:
        while (Left_encoder() * 0.0576 - cm0) < cm:
            await uasyncio.sleep_ms(10)
    elif cm < 0:
        while (Left_encoder() * 0.0576 - cm0) > cm:
            await uasyncio.sleep_ms(10)
    Stop_motors(inertia)
 
def Set_motors (lspeed, rspeed):
    global PID_task
    if PID_task:
        PID_task.cancel()
        PID_task = None
    if lspeed > 0:
        left_motor_PWM.duty(int(lspeed * 0.7 * Motor_L_correction))
        left_motor_pin1.value(1)
        left_motor_pin2.value(0)
    elif lspeed < 0:
        left_motor_PWM.duty(int(abs(lspeed * 0.7 * Motor_L_correction)))
        left_motor_pin1.value(0)
        left_motor_pin2.value(1)
    else:
        left_motor_PWM.duty(0)
        left_motor_pin1.value(0)
        left_motor_pin2.value(0)
    if rspeed > 0:
        right_motor_PWM.duty(int(rspeed * 0.7 * Motor_R_correction))
        right_motor_pin1.value(1)
        right_motor_pin2.value(0)
    elif rspeed < 0:
        right_motor_PWM.duty(int(abs(rspeed * 0.7 * Motor_R_correction)))
        right_motor_pin1.value(0)
        right_motor_pin2.value(1)
    else:
        right_motor_PWM.duty(0)
        right_motor_pin1.value(0)
        right_motor_pin2.value(0)
 
# ---------------------
# map
# ---------------------
 
def Map_value(x, in_min, in_max, out_min, out_max):
    return (x - in_min) * (out_max - out_min) / (in_max - in_min) + out_min
 
# ---------------------
# Modular pin
# ---------------------
_PORTS = {
    "A": (1, 2),
    "B": (3, 4),
    "C": (5, 6),
    "D": (7, 8),
    "E": (9, 10),
}
 
def P_ports(port):
    return _PORTS[port]
 
def P_type(state, port):
    global P_pin
    S1, S2 = P_ports(port)
    if state == 'D_IN':
        P_pin[S1] = Pin(S1, Pin.IN)
    elif state == 'D_OUT':
        P_pin[S1] = Pin(S1, Pin.OUT)
    elif state == 'PWM':
        P_pin[S1] = PWM(Pin(S1), freq=1000)
    elif state == 'ADC':
        P_pin[S1] = ADC(Pin(S1))
        P_pin[S1].atten(ADC.ATTN_11DB)
    elif state == 'Servo':
        P_pin[S1] = PWM(Pin(S1), freq=50)
 
def P(state, port, valueP):
    global Value
    S1, S2 = P_ports(port)
    if state == 'D_IN':
        Value = P_pin[S1].value()
        return Value
    elif state == 'D_OUT':
        P_pin[S1].value(valueP)
    elif state == 'PWM':
        P_pin[S1].duty(valueP)
    elif state == 'ADC':
        Value = P_pin[S1].read()
        return Value
    elif state == 'Servo':
        P_pin[S1].duty(Servo_duty(valueP))
 
def Servo_duty(Servo_A):
    if Servo_A < 0:
        Servo_A = 0
    elif Servo_A > 180:
        Servo_A = 180
    pulse_us = 500 + (Servo_A/ 180) * 2000  
    duty = int(pulse_us / 20000 * 1023)      
    return duty