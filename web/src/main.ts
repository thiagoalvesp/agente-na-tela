import { initFederation } from '@angular-architects/native-federation';

// O Angular só pode ser importado depois daqui: quem diz de onde ele vem é a federação.
initFederation('federation.manifest.json')
  .then(async ({ loadRemoteModule }) => {
    const { iniciar } = await import('./bootstrap');
    await iniciar((nome) => loadRemoteModule(nome, './montar'));
  })
  .catch((erro) => console.error(erro));
