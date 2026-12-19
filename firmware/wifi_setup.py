import network
import ujson
import utime
 
CONFIG_FILE = "config.json"
LAST_NETWORK_FILE = "last_network.json"
TIMEOUT_MS = 15000
ssid = {}
password = {}
 
 
def _cargar_configuracion():
    try:
        with open(CONFIG_FILE, "r") as f:
            config = ujson.load(f)
        return config["ssid0"], config["password0"], config["ssid1"], config["password1"], config["ssid2"], config["password2"], config["ssid3"], config["password3"], config["ssid4"], config["password4"]
    except (OSError, ValueError, KeyError):
        return None
 
 
def _cargar_ultimo_indice():
    try:
        with open(LAST_NETWORK_FILE, "r") as f:
            data = ujson.load(f)
        return data["indice"]
    except (OSError, ValueError, KeyError):
        return 0
 
 
def _guardar_ultimo_indice(indice):
    l_N = _cargar_ultimo_indice()
    if l_N != indice:
        with open(LAST_NETWORK_FILE, "w") as f:
            ujson.dump({"indice": indice}, f)
 
 
def conectar():
    global ssid, password
    credenciales = _cargar_configuracion()
    if credenciales is None:
        print("wifi_setup: no hay wifi_config.json valido, no se puede conectar")
        return False
 
    ssid[0], password[0], ssid[1], password[1], ssid[2], password[2], ssid[3], password[3], ssid[4], password[4] = credenciales
 
    wlan = network.WLAN(network.STA_IF)
    wlan.active(True)
 
    if wlan.isconnected():
        print("wifi_setup: ya estaba conectado, IP:", wlan.ifconfig()[0])
        return True
    number = _cargar_ultimo_indice()
    trys = 0
    while True:
        while True:
            ssidf = ssid[number]
            passwordf = password[number]
            if ssidf == None:
                number += 1
                trys += 1
                print("error")
                if number == 5:
                    number = 0
                if trys == 10:
                    return False
            else:
                break
 
        wlan.connect(ssidf, passwordf)
        inicio = utime.ticks_ms()
        while not wlan.isconnected():
            if utime.ticks_diff(utime.ticks_ms(), inicio) > TIMEOUT_MS:
                print("wifi_setup: timeout, no se pudo conectar a '%s'" % ssidf)
                break
            utime.sleep_ms(200)
 
        if wlan.isconnected():
            _guardar_ultimo_indice(number)
            break
 
        trys += 1
        wlan.disconnect()
        if trys == 10:
            return False
        number += 1
        if number == 5:
            number = 0
 
    print("wifi_setup: conectado, IP:", wlan.ifconfig()[0])
    return True