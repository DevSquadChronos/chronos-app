export const es: Record<string, string> = {
    'tray.pause': 'Pausar',
    'tray.resume': 'Reanudar',
    'tray.openChronos': 'Abrir Chronos',
    'tray.signOut': 'Cerrar sesión',
    'tray.quit': 'Salir',
    'tray.noActiveSession': 'Ninguna sesión activa',
    'tray.moreCount': 'Más… ({{count}})',
    'tray.unableToLoadTasks': 'No se pudieron cargar las tareas',

    'confirm.cancel': 'Cancelar',
    'confirm.ok': 'OK',
    'confirm.pauseSignOut.message': '¿Pausar el seguimiento y cerrar sesión?',
    'confirm.pauseSignOut.detail':
        'El temporizador está en marcha. Cerrar sesión lo pausa primero para guardar el tiempo registrado hasta ahora.',
    'confirm.pauseSignOut.confirm': 'Pausar el seguimiento y cerrar sesión',
    'confirm.signOut.message': '¿Cerrar sesión?',
    'confirm.signOut.detailPaused':
        'Tu registro de tiempo en pausa ya está guardado. Estará esperando cuando vuelvas a iniciar sesión.',
    'confirm.signOut.detailSignedIn':
        'Tendrás que iniciar sesión de nuevo para seguir registrando tiempo.',
    'confirm.signOut.confirm': 'Cerrar sesión',
    'confirm.offline.message': 'Estás sin conexión',
    'confirm.offline.detail':
        'Reconéctate a internet antes de cerrar sesión para que tu tiempo registrado termine de sincronizarse.',
    'confirm.blocked.message': 'Aún no puedes cerrar sesión',
    'confirm.blocked.detail_one':
        '{{count}} elemento sin sincronizar no se pudo enviar al servidor. Revisa tu conexión e inténtalo de nuevo — cerrar sesión ahora arriesgaría perderlo.',
    'confirm.blocked.detail_other':
        '{{count}} elementos sin sincronizar no se pudieron enviar al servidor. Revisa tu conexión e inténtalo de nuevo — cerrar sesión ahora arriesgaría perderlos.',

    'timebox.warning.title': 'Quedan 10 minutos',
    'timebox.warning.body': '{{task}} · timebox de {{limit}}',
    'timebox.reached.title': 'Timebox alcanzado',
    'timebox.reached.body': '{{task}} · {{limit}} · {{state}}',
    'timebox.paused': 'Temporizador en pausa',
    'timebox.running': 'Temporizador aún en marcha',
    'timebox.left': '{{duration}} restante',
    'timebox.over': '{{duration}} de más',

    'update.ready.title': 'Actualización disponible',
    'update.ready.body':
        'Chronos {{version}} está disponible. Instálala en Ajustes → Actualizaciones.'
};
