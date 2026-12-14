'use strict';

// Prueba manual del acceso FTP del hotel: npm run probar-ftp
// No toca las reservas. Sube un .txt (no .xml, para que FrontHotel no lo tome) y lo borra.
const path = require('node:path');
const { Readable } = require('node:stream');
const { conectar, leerCertificado } = require('./ftp');

try {
    process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (error) {
    if (error.code !== 'ENOENT') throw error;
}

const AYUDA = {
    conectar: 'No se pudo entrar. Si el error es 530, revisa usuario y contraseña. Si es de tiempo o conexión, el puerto 21 no está abierto para este servidor.',
    subir: 'Entró, pero no pudo subir. Revisar el rango pasivo 50000-50100 y el permiso de escritura del usuario.',
    renombrar: 'Subió, pero no pudo renombrar. Revisar los permisos del usuario en la carpeta.'
};

async function probar(env = process.env) {
    const faltan = ['FTP_HOST', 'FTP_USER', 'FTP_PASS'].filter(nombre => !env[nombre]);
    if (faltan.length) {
        console.log(`Faltan datos en el .env: ${faltan.join(', ')}`);
        return false;
    }

    const puerto = Number(env.FTP_PORT || 21);
    const seguro = env.FTP_SECURE === 'si';
    const base = `prueba-web-${Date.now()}`;
    let cliente;
    let paso = 'conectar';

    try {
        console.log(`Conectando a ${env.FTP_HOST}:${puerto} (${seguro ? 'FTPS' : 'FTP sin cifrar'})...`);
        cliente = await conectar(env);
        console.log('1. Conexión y usuario: BIEN');

        paso = 'subir';
        await cliente.uploadFrom(Readable.from(['Prueba de acceso desde la pagina web.\r\n']), `${base}.tmp`);
        console.log('2. Subir archivo: BIEN');

        paso = 'renombrar';
        await cliente.rename(`${base}.tmp`, `${base}.txt`);
        console.log('3. Renombrar archivo: BIEN');

        try {
            await cliente.remove(`${base}.txt`);
            console.log('4. Borrar archivo de prueba: BIEN');
        } catch (error) {
            console.log(`4. No se pudo borrar ${base}.txt (${error.message}). Se puede borrar a mano.`);
        }
        console.log('RESULTADO: el acceso FTP funciona.');
        return true;
    } catch (error) {
        console.log(`FALLO al ${paso}: ${error.message}`);
        if (seguro && !env.FTP_HUELLA && /self[- ]signed|unable to verify/i.test(error.message)) {
            const certificado = await leerCertificado(env.FTP_HOST, puerto);
            console.log('El certificado del hotel es propio. No se envió la contraseña.');
            console.log('Si es correcto, agrega esta línea al .env y vuelve a ejecutar:');
            console.log(`FTP_HUELLA=${certificado.fingerprint256}`);
        } else {
            console.log(AYUDA[paso]);
        }
        return false;
    } finally {
        if (cliente) cliente.close();
    }
}

if (require.main === module) {
    probar().then(bien => { process.exitCode = bien ? 0 : 1; });
}

module.exports = { probar };
