'use strict';

// Pruebas del envío de reservas. No envían correos ni se conectan a ningún sitio externo.
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { calcularTotal } = require('../public/precios');
const { crearServidor } = require('./web');
const { nombreXml, crearEnvioFtp } = require('./ftp');
const { crearReserva } = require('./reservas');
const { enviarCorreos, leerConfigCorreo } = require('./correo');
const { POLITICA, ACEPTACION } = require('./textos');

const raiz = path.join(__dirname, '..');
const datosTemporales = fs.mkdtempSync(path.join(os.tmpdir(), 'reservas-prueba-'));
const dia = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const reserva = {
    idioma: 'es', habitacion: 'deluxe-doble', checkin: dia(10), checkout: dia(12),
    personas: '2', personasAdicionales: '1', nombre: 'PRUEBA <b>Huesped</b>', email: 'huesped@prueba.local',
    telefono: '6000-0000', mensaje: 'mi tarjeta es 4111 1111 1111 1111', aceptaPoliticas: 'si',
    tarjetaMarca: 'visa', tarjetaUltimos4: '1111', numeroTarjeta: '4111111111111111', vencimiento: '12/30'
};

const pruebas = [];
const prueba = (nombre, fn) => pruebas.push([nombre, fn]);

prueba('total: 2 noches, 1 persona adicional, 10%', () => {
    const p = calcularTotal(reserva);
    assert.deepStrictEqual([p.noches, p.porNoche, p.total, p.primeraNoche], [2, 120, 264, 132]);
});
prueba('total: la Jr. Suite Doble incluye 3 personas', () => {
    assert.strictEqual(calcularTotal({ ...reserva, habitacion: 'jr-suite-doble' }).porNoche, 135);
});
prueba('total: no calcula si se supera la capacidad', () => {
    assert.strictEqual(calcularTotal({ ...reserva, habitacion: 'deluxe-king' }), null);
});
prueba('textos de política iguales en la página y en el servidor', () => {
    const html = fs.readFileSync(path.join(raiz, 'public', 'index.html'), 'utf8');
    const traducciones = fs.readFileSync(path.join(raiz, 'public', 'translation.js'), 'utf8');
    for (const parrafo of [...POLITICA.es, ACEPTACION.es]) assert.ok(html.includes(parrafo), parrafo);
    for (const parrafo of [...POLITICA.en, ACEPTACION.en]) assert.ok(traducciones.includes(parrafo), parrafo);
});
prueba('modo smtp sin destinatario del hotel no envía', () => {
    const config = leerConfigCorreo({ MODO_CORREO: 'smtp', SMTP_HOST: 'x', SMTP_USER: 'u', SMTP_PASS: 'p' });
    assert.deepStrictEqual(config.faltan, ['CORREO_HOTEL']);
});

async function conServidor(fn, extra = {}) {
    const servidor = crearServidor({ raiz, env: { CARPETA_DATOS: datosTemporales, CORREO_HOTEL: 'hotel@prueba.local', ...extra } });
    await new Promise(listo => servidor.listen(0, '127.0.0.1', listo));
    try {
        await fn(`http://127.0.0.1:${servidor.address().port}`);
    } finally {
        servidor.closeAllConnections();
        servidor.close();
    }
}
const enviar = (base, cuerpo) => fetch(`${base}/api/reservas`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
});

prueba('reserva completa: se guarda, genera XML y los dos correos, sin número de tarjeta', () => conServidor(async base => {
    const respuesta = await enviar(base, reserva);
    const resultado = await respuesta.json();
    assert.strictEqual(respuesta.status, 201);
    assert.deepStrictEqual(resultado.correo, { hotel: true, huesped: true });
    const leer = (carpeta, nombre) => fs.readFileSync(path.join(datosTemporales, carpeta, nombre), 'utf8');
    const n = resultado.numero;
    const archivos = [
        leer('reservas', `${n}.json`), leer('reservas', `${n}.xml`),
        leer('correos', `${n}-hotel.html`), leer('correos', `${n}-huesped.html`),
        leer('correos', `${n}-hotel.eml`), leer('correos', `${n}-huesped.eml`)
    ];
    for (const contenido of archivos) assert.ok(!/4111[ -]?1111[ -]?1111/.test(contenido), 'aparece el número de tarjeta');
    const [, xml, hotel, huesped] = archivos;
    assert.ok(xml.includes(`<Localizer>${n}</Localizer>`));
    assert.ok(hotel.includes('terminada en 1111'));
    assert.ok(!huesped.includes('1111 (') && !huesped.includes('mi tarjeta'));
    assert.ok(huesped.includes('pendiente de confirmación') && huesped.includes(POLITICA.es[1]));
    assert.ok(!hotel.includes('<b>Huesped</b>'), 'el HTML del huésped no se escapó');
}));
prueba('numeración: consecutiva desde 30001, sin repetir con envíos a la vez', async () => {
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'numeros-prueba-'));
    try {
        fs.writeFileSync(path.join(carpeta, '1795792521832.json'), '{}'); // prueba antigua, se ignora
        const primera = await crearReserva(reserva, { carpeta });
        assert.strictEqual(primera.numero, '30001');
        const varias = await Promise.all([1, 2, 3].map(() => crearReserva(reserva, { carpeta })));
        assert.deepStrictEqual(varias.map(r => r.numero).sort(), ['30002', '30003', '30004']);
        assert.strictEqual((await crearReserva(reserva, { carpeta, numeroInicial: 40000 })).numero, '40000');
    } finally {
        fs.rmSync(carpeta, { recursive: true, force: true });
    }
});
prueba('rechaza: sin aceptar política, fecha pasada, varios correos, fecha imposible', () => conServidor(async base => {
    for (const cambio of [{ aceptaPoliticas: '' }, { checkin: dia(-3) }, { email: 'a@b.com,c@d.com' }, { checkin: '2027-02-31', checkout: '2027-03-05' }]) {
        const respuesta = await enviar(base, { ...reserva, ...cambio });
        assert.strictEqual(respuesta.status, 400, JSON.stringify(cambio));
    }
}));
prueba('freno: el sexto envío seguido se rechaza', () => conServidor(async base => {
    let ultimo;
    for (let i = 0; i < 6; i += 1) ultimo = await enviar(base, { ...reserva, aceptaPoliticas: '' });
    assert.strictEqual(ultimo.status, 429);
}));
prueba('si el correo falla, no se lanza error', async () => {
    const guardada = { numero: '1', datos: { ...reserva, personasAdicionales: '1' }, precio: calcularTotal(reserva) };
    const original = console.error;
    console.error = () => {};
    try {
        const resultado = await enviarCorreos(guardada, {
            config: { modo: 'smtp', hotel: ['h@prueba.local'], remitente: 'w@prueba.local' },
            transporte: { sendMail: async () => { throw new Error('sin conexión'); } }
        });
        assert.deepStrictEqual([resultado.hotel, resultado.huesped], [false, false]);
    } finally {
        console.error = original;
    }
});
prueba('no se pueden descargar archivos privados', () => conServidor(async base => {
    for (const ruta of ['/.env', '/app.js', '/%2e%2e/package.json', '/..%5capp.js', '/%2e%2e%2fservidor%2fweb.js']) {
        assert.strictEqual((await fetch(base + ruta)).status, 404, ruta);
    }
    assert.strictEqual((await fetch(`${base}/`)).status, 200);
    assert.strictEqual((await fetch(`${base}/precios.js`)).status, 200);
}));

// FTP simulado en memoria: guarda lo subido y aplica el cambio de nombre.
async function conFtp(fn) {
    const archivos = new Map();
    const servidor = net.createServer(control => {
        let datos, pasivo, origen;
        const decir = linea => control.write(`${linea}\r\n`);
        decir('220 hola');
        control.on('error', () => {});
        control.on('data', bloque => bloque.toString().split('\r\n').filter(Boolean).forEach(linea => {
            const orden = linea.split(' ')[0];
            const valor = linea.slice(orden.length + 1);
            if (orden === 'USER') decir('331 clave');
            else if (orden === 'PASS') decir(valor === 'buena' ? '230 ok' : '530 no');
            else if (orden === 'EPSV') {
                datos = new Promise(listo => {
                    pasivo = net.createServer(listo).listen(0, '127.0.0.1', () => decir(`229 ok (|||${pasivo.address().port}|)`));
                });
            } else if (orden === 'STOR') {
                decir('150 va');
                datos.then(canal => {
                    const partes = [];
                    canal.on('data', parte => partes.push(parte));
                    canal.on('end', () => {
                        archivos.set(valor, Buffer.concat(partes).toString('utf8'));
                        pasivo.close();
                        decir('226 ok');
                    });
                });
            } else if (orden === 'RNFR') { origen = valor; decir('350 ok'); }
            else if (orden === 'RNTO') { archivos.set(valor, archivos.get(origen)); archivos.delete(origen); decir('250 ok'); }
            else decir('200 ok');
        }));
    });
    await new Promise(listo => servidor.listen(0, '127.0.0.1', listo));
    const env = { FTP_ACTIVO: 'si', FTP_HOST: '127.0.0.1', FTP_PORT: String(servidor.address().port), FTP_USER: 'u', FTP_PASS: 'buena' };
    try {
        await fn(env, archivos);
    } finally {
        servidor.close();
    }
}
async function esperar(condicion) {
    for (let i = 0; i < 200 && !condicion(); i += 1) await new Promise(listo => setTimeout(listo, 25));
    assert.ok(condicion(), 'no ocurrió a tiempo');
}

prueba('nombre del XML: como el ejemplo, con hora de Panamá', () => {
    assert.strictEqual(nombreXml('20003', '2026-06-30T14:09:52Z'), '1749_20003_20260630090952.xml');
});
prueba('FTP: la reserva nueva llega al hotel; las anteriores no se envían', () => conFtp(async (env, archivos) => {
    const carpeta = path.join(datosTemporales, 'reservas');
    const antes = fs.existsSync(carpeta) ? fs.readdirSync(carpeta).filter(n => n.endsWith('.xml')).length : 0;
    await conServidor(async base => {
        const { numero } = await (await enviar(base, reserva)).json();
        await esperar(() => fs.existsSync(path.join(carpeta, `${numero}.enviado`)));
        const nombres = [...archivos.keys()];
        assert.strictEqual(nombres.length, 1, `subidos con ${antes} reservas anteriores: ${nombres}`);
        assert.ok(new RegExp(`^1749_${numero}_\\d{14}\\.xml$`).test(nombres[0]), nombres[0]);
        assert.strictEqual(archivos.get(nombres[0]), fs.readFileSync(path.join(carpeta, `${numero}.xml`), 'utf8'));
        assert.ok(!fs.existsSync(path.join(carpeta, `${numero}.pendiente`)));
    }, env);
}));
prueba('FTP: si falla queda pendiente y se entrega al reintentar', () => conFtp(async (env, archivos) => {
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'ftp-prueba-'));
    const original = console.error;
    console.error = () => {};
    try {
        const nueva = await crearReserva(reserva, { carpeta });
        const malo = crearEnvioFtp({ carpeta, env: { ...env, FTP_PASS: 'mala' } });
        await malo.agregar(nueva);
        await malo.enviar();
        assert.ok(fs.existsSync(path.join(carpeta, `${nueva.numero}.pendiente`)));
        assert.strictEqual(archivos.size, 0);
        await crearEnvioFtp({ carpeta, env }).enviar();
        assert.ok(fs.existsSync(path.join(carpeta, `${nueva.numero}.enviado`)));
        assert.strictEqual(archivos.size, 1);
    } finally {
        console.error = original;
        fs.rmSync(carpeta, { recursive: true, force: true });
    }
}));
prueba('FTP apagado: no marca ni envía', () => conFtp(async (env, archivos) => {
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'ftp-prueba-'));
    try {
        const nueva = await crearReserva(reserva, { carpeta });
        const envio = crearEnvioFtp({ carpeta, env: { ...env, FTP_ACTIVO: 'no' } });
        await envio.agregar(nueva);
        await envio.enviar();
        assert.ok(!fs.existsSync(path.join(carpeta, `${nueva.numero}.pendiente`)));
        assert.strictEqual(archivos.size, 0);
    } finally {
        fs.rmSync(carpeta, { recursive: true, force: true });
    }
}));
prueba('contacto: guarda y prepara el correo; rechaza datos malos y robots', () => conServidor(async base => {
    const contacto = cuerpo => fetch(`${base}/api/contacto`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
    });
    const bueno = { nombre: 'PRUEBA', email: 'h@prueba.local', telefono: '6000-0000', asunto: '', mensaje: 'Hola <b>hotel</b>' };
    assert.strictEqual((await contacto(bueno)).status, 201);
    assert.ok(fs.readdirSync(path.join(datosTemporales, 'correos')).some(n => /^contacto-\d+\.eml$/.test(n)));
    assert.strictEqual(fs.readdirSync(path.join(datosTemporales, 'contactos')).length, 1);
    assert.strictEqual((await contacto({ ...bueno, email: 'mal' })).status, 400);
    assert.strictEqual((await contacto({ ...bueno, sitioWeb: 'x' })).status, 400);
}));

(async () => {
    let fallos = 0;
    for (const [nombre, fn] of pruebas) {
        try {
            await fn();
            console.log('OK   ', nombre);
        } catch (error) {
            fallos += 1;
            console.log('FALLA', nombre, '->', error.message);
        }
    }
    fs.rmSync(datosTemporales, { recursive: true, force: true });
    console.log(`${pruebas.length - fallos}/${pruebas.length} pruebas correctas`);
    process.exitCode = fallos ? 1 : 0;
})();
