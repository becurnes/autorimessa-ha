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
Installa rendiCo 1.9 e Autorimessa 1.2 o successivi dai rispettivi repository. Genera una password casuale di almeno 32 caratteri nel tuo gestore password. Copiala nella configurazione di rendiCo in **chiave_autorimessa** e in quella di Autorimessa in **chiave_rendico**, poi salva e riavvia entrambe le app. Il collegamento usa la rete interna di Home Assistant. Se hai configurato un utente autorizzato in rendiCo, usa quel login anche in Autorimessa.

Quando registri un nuovo rifornimento, indica se hai già ricevuto il rimborso completo. Un pieno da rimborsare viene diviso tra Mamma e Papà. Per un pieno saldato, in rendiCo apri le spese del mese e scegli il pagatore: l’attribuzione registra spesa e versamento per quella persona. I movimenti bancari contabilizzati con data operazione e importo uguali vengono collegati quando la corrispondenza è unica in entrambe le direzioni. In caso di ambiguità usa **Collega esistente**. Lo stato è visibile nei movimenti del mese dopo il salvataggio del file. Per inviare un rifornimento storico, aprilo, rispondi alla domanda sul rimborso e salva.

## Consumi, indirizzi e scontrini

In **Analisi**, ogni intervallo va da un pieno completo al successivo dello stesso carburante. L’app usa le letture del contachilometri e somma quantità e importi dei rabbocchi intermedi e del pieno di chiusura. Il costo/km riguarda il carburante. Per ogni intervallo l’app confronta consumo e costo/km con il precedente intervallo calcolabile per lo stesso carburante, se disponibile.

Durante un rifornimento, **Acquisisci indirizzo dalla posizione** richiede HTTPS e il permesso di geolocalizzazione. Premendo il pulsante, il browser invia a [Photon](https://github.com/komoot/photon) le coordinate arrotondate a quattro decimali per suggerire un indirizzo. L’indirizzo si può inserire o correggere a mano.

Puoi allegare una foto a rifornimenti, manutenzioni e spese. Dopo il salvataggio la trovi con il pulsante **Scontrino** nel diario. Le foto vengono ridimensionate e salvate come JPEG nel garage, insieme ai dati inclusi nel backup. Il garage ha un limite complessivo di 16 MiB per i salvataggi.
