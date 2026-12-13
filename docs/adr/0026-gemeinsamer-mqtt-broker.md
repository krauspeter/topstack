# ADR-0026: Ein gemeinsamer MQTT-Broker im Plattform-Stack

- Status: angenommen (13.12.2026)
- Datum: 2026-12-13
- Ändert: [ADR-0007](0007-betrieb-minipc-docker.md)

## Kontext
Seit Phase 3 startet TopStack einen eigenen Mosquitto auf Port 1883. Genutzt wird er nicht: Die API verbindet sich noch nicht mit MQTT, das Steuergerät kommt erst mit v3.0. Auf dem Heimserver soll jetzt zusätzlich der Plattform-Stack aus dem Repo `heimserver` laufen (Mosquitto und Home Assistant, zuerst für AquaPilot). Er braucht denselben Port.

## Entscheidung
- Es gibt einen Broker für alle Projekte. Er gehört zum Plattform-Stack im Repo `heimserver`.
- TopStack verliert den Dienst `mqtt`, die `mosquitto.conf` und das Volume `mqtt-data`.
- Die Topics (`topstack/v1/…`, siehe [Schnittstellen](../schnittstellen.md)) bleiben wie festgelegt.

## Folgen
- Der Stack startet mit einem Dienst und einer Passwortdatei weniger.
- `docker compose up -d` entfernt den alten Container nicht. `topstack-mqtt-1` läuft weiter und belegt Port 1883, bis er einmal von Hand entfernt wird. Das geht erst, wenn die Produktion auf einem Release ohne `mqtt` steht; die Schritte stehen in `infra/README.md` im Repo `heimserver`.
- Der Monitor `MQTT` in Uptime Kuma wird vorher gelöscht, sonst meldet er einen Ausfall.
- Mit dem Steuergerät (v3.0) bekommt TopStack im Repo `heimserver` eigene Benutzer und eine ACL. Wie die API den Broker aus ihrem Docker-Netz erreicht, wird dann festgelegt.

## Alternativen
- **Zwei Broker auf verschiedenen Ports:** TopStack bliebe unverändert, aber Benutzer, Updates und Überwachung wären doppelt, und AquaPilot bräuchte einen Sonderport.
- **Der Broker bleibt bei TopStack:** Home Assistant und AquaPilot würden von den Updates einer Spiele-App abhängen.
