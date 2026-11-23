export const pt: Record<string, string> = {
    'tray.pause': 'Pausar',
    'tray.resume': 'Retomar',
    'tray.openChronos': 'Abrir Chronos',
    'tray.signOut': 'Sair',
    'tray.quit': 'Encerrar',
    'tray.noActiveSession': 'Nenhuma sessão ativa',
    'tray.moreCount': 'Mais… ({{count}})',
    'tray.unableToLoadTasks': 'Não foi possível carregar as tarefas',

    'confirm.cancel': 'Cancelar',
    'confirm.ok': 'OK',
    'confirm.pauseSignOut.message': 'Pausar o rastreamento e sair?',
    'confirm.pauseSignOut.detail':
        'O timer está rodando. Sair pausa ele antes para que o tempo registrado até agora seja salvo.',
    'confirm.pauseSignOut.confirm': 'Pausar o rastreamento e sair',
    'confirm.signOut.message': 'Sair?',
    'confirm.signOut.detailPaused':
        'Seu registro de tempo pausado já está salvo. Ele estará esperando quando você entrar de novo.',
    'confirm.signOut.detailSignedIn':
        'Você precisará entrar de novo para continuar registrando o tempo.',
    'confirm.signOut.confirm': 'Sair',
    'confirm.offline.message': 'Você está offline',
    'confirm.offline.detail':
        'Reconecte-se à internet antes de sair para que o tempo registrado termine de sincronizar.',
    'confirm.blocked.message': 'Ainda não é possível sair',
    'confirm.blocked.detail_one':
        '{{count}} item não sincronizado não pôde ser enviado ao servidor. Verifique sua conexão e tente de novo — sair agora arriscaria perdê-lo.',
    'confirm.blocked.detail_other':
        '{{count}} itens não sincronizados não puderam ser enviados ao servidor. Verifique sua conexão e tente de novo — sair agora arriscaria perdê-los.',

    'timebox.warning.title': 'Faltam 10 minutos',
    'timebox.warning.body': '{{task}} · timebox de {{limit}}',
    'timebox.reached.title': 'Timebox atingido',
    'timebox.reached.body': '{{task}} · {{limit}} · {{state}}',
    'timebox.paused': 'Timer pausado',
    'timebox.running': 'Timer ainda em execução',
    'timebox.left': '{{duration}} restante',
    'timebox.over': '{{duration}} além',

    'update.ready.title': 'Atualização disponível',
    'update.ready.body':
        'O Chronos {{version}} está disponível. Instale em Configurações → Atualizações.'
};
