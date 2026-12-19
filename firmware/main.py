print("Hello, ESP32-S3!")
from robotlib import *
import uasyncio
import OTA_link
import wifi_setup

wifi_setup.conectar()


async def main():
    Reset_angle()
    uasyncio.create_task(Read_angle())
    uasyncio.create_task(OTA_link.iniciar_servidor_wifi())
    await Buzzer(330, 500)
    await Buzzer(440, 500)
    await Buzzer(330, 500)
    await Wait_until(Button, "==", 0)
    import program
    await program.setup()


uasyncio.run(main())