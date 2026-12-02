# Autorimessa per Home Assistant

Garage personale per registrare rifornimenti, spese, manutenzioni e scadenze da iPhone e Mac. Il database SQLite risiede sul dispositivo che esegue Home Assistant.

[Aggiungi il repository al tuo Home Assistant](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fbecurnes%2Fautorimessa-ha)

1. Conferma l’aggiunta nello store di Home Assistant OS. In alternativa apri **Impostazioni → App → Installa app → ⋮ → Repository** e inserisci `https://github.com/becurnes/autorimessa-ha`.
2. Cerca **Autorimessa**, installala e avviala. Attiva **Mostra nella barra laterale**. Mantieni attiva la modalità di protezione.
3. Per limitare l’accesso a un singolo amministratore, nella configurazione dell’app imposta **utente_autorizzato** al nome utente di login di Home Assistant, salva e riavvia.
4. Apri **Interfaccia web**. Aggiungi un veicolo oppure scegli **Importa storico** e seleziona un backup personale in formato Autorimessa. Ogni utente ha il proprio garage.
5. Fuori casa apri Home Assistant dal tuo indirizzo Nabu Casa e seleziona **Autorimessa**. Puoi usare l’autenticazione a due fattori di Home Assistant.

## Dati e sicurezza

Il servizio accetta soltanto richieste dal proxy Ingress del Supervisor con un’identità utente. Tutti i percorsi applicano questi controlli. Il componente non richiede porte pubblicate, privilegi sull’host o accesso alle API amministrative. Il processo web gira con UID e GID 10001. La directory privata dei dati ha permessi 0700 e il database 0600. Il profilo AppArmor predefinito è abilitato.

Le scritture richiedono JSON e un header applicativo. Le revisioni impediscono la sovrascrittura silenziosa di modifiche concorrenti. Il server limita le dimensioni delle richieste. Immagine base e dipendenza Python sono fissate tramite digest e hash.

Includi Autorimessa nei backup cifrati di Home Assistant. Puoi esportare un singolo garage da **Dati e backup**. Il JSON esportato è in chiaro e può contenere documenti e posizioni.
## Rifornimenti da Autorimessa
Installa rendiCo 1.8 e Autorimessa 1.1 o successivi dai rispettivi repository. Genera una password casuale di almeno 32 caratteri nel tuo gestore password. Copiala nella configurazione di rendiCo in **chiave_autorimessa** e in quella di Autorimessa in **chiave_rendico**, poi salva e riavvia entrambe le app. Il collegamento usa la rete interna di Home Assistant. Se hai configurato un utente autorizzato in rendiCo, usa quel login anche in Autorimessa.

Quando salvi il pieno, indica il nome della persona presente in rendiCo e se hai ricevuto l'intero rimborso. Sì registra spesa e primo versamento alla data del pieno. No registra la sola spesa. Puoi cambiare la risposta da Autorimessa se ricevi il rimborso in seguito. I movimenti bancari contabilizzati con data operazione e importo uguali vengono collegati quando la corrispondenza è unica in entrambe le direzioni. In caso di ambiguità usa **Collega esistente**. Lo stato è visibile nei movimenti del mese dopo il salvataggio del file. I pieni storici importati con un backup entrano nel rendiconto solo se li apri, completi i campi e li salvi.
