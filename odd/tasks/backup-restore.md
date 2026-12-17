# Exportar e importar respaldo

## Specs

- S1: En SettingsView agregar botón "Exportar respaldo" que descargue un archivo JSON con todo el state (deals, projects, events, lost, customers, settings) y la fecha en el nombre (ej: `rapport-backup-2025-01-15.json`).
- S2: En SettingsView agregar botón "Importar respaldo" que permita cargar un archivo JSON.
- S3: Al importar, validar la estructura del JSON (debe tener las propiedades esperadas con tipos correctos).
- S4: Si la validación pasa, mostrar confirmación dentro de la app antes de reemplazar los datos ("Esto reemplazará todos tus datos actuales").
- S5: Guardar en settings la fecha del último respaldo exportado (`lastBackupAt: string | null`).
- S6: Mostrar en SettingsView la fecha del último respaldo. Si pasaron más de 7 días (o nunca se hizo), mostrar aviso amarillo "Hace más de 7 días que no exportás un respaldo".
- S7: Todos los textos con `t()` y traducciones en `src/i18n/en.ts`.
- S8: Test que exporte el state, lo importe y compruebe que los datos quedan iguales.

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S1, S5, S7 | inline | |
| T2 | S2, S3, S4, S7 | inline | |
| T3 | S6, S7 | inline | |
| T4 | S8 | inline | |

## Log

- L1: "Agrega en Ajustes 'Exportar respaldo' (descarga un archivo JSON con todos los datos y ajustes, con la fecha en el nombre) e 'Importar respaldo' (carga ese JSON, valida su estructura y pide confirmación antes de reemplazar los datos). Muestra la fecha del último respaldo y un aviso si pasaron más de 7 días. Agrega un test que exporte e importe y compruebe que los datos quedan iguales."
