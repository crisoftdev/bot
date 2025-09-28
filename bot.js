const qrcode = require('qrcode-terminal');
const { Client, LocalAuth, MessageMedia, Location } = require('whatsapp-web.js');
const express = require('express');
const mysql = require('mysql');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const formidable = require('formidable');
const nodemailer = require('nodemailer');
const cors = require('cors');
const bodyParser = require('body-parser');
const puppeteer = require('puppeteer');

const Jorge = '5491157031787@c.us'
const Cristian = '5491145366301@c.us'
const hoy = new Date().toLocaleString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true, // Usa formato de 12 horas (puedes cambiarlo a false para 24 horas)
});

// Configura el transporte del correo con los mismos datos que en tu código de VB.NET
const transporter = nodemailer.createTransport({
    host: 'vxct8007.avnam.net', // host SMTP
    port: 587,                  // puerto
    secure: false,              // false para el puerto 587 sin SSL
    auth: {
        user: 'noreply@distritec.com.ar',  // tu correo
        pass: 'RT58i.j@2T49!'                 // tu contraseña
    },
    tls: {
        rejectUnauthorized: false // permite certificados autofirmados
    }
});

// Configura los detalles del correo
function sendEmail(to, htmlContent) {
    const mailOptions = {
        from: '"Whatsapp" <noreply@distritec.com.ar>', // remitente
        to: to,                                     // destinatario dinámico
        subject: 'ENVIAR FACTURA',                // asunto
        html: htmlContent,                          // contenido HTML dinámico
        priority: 'normal'                          // prioridad
    };

    // Envía el correo
    transporter.sendMail(mailOptions, (error, info) => {
        if (error) {
            return console.log('Error al enviar el correo:', error);
        }
        console.log('Correo enviado: %s', info.messageId);
    });
}


const app = express();
app.use(express.json());


app.use(cors({
    origin: 'http://localhost:5173', // Cambia a 5173, el puerto de Vite
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type']
}));
app.use(bodyParser.json());

// Cliente de WhatsApp
const client = new Client({
    authStrategy: new LocalAuth() // Usa LocalAuth para guardar la sesión
});

let conversationState = {}; // Guarda el estado de la conversación para cada usuario

client.on('qr', (qr) => {
    // Genera el QR en la terminal
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('Cliente de WhatsApp está listo.');
});
const resetConversation = (from) => {
    conversationState[from] = { step: 'start' };
};
const extractPhoneNumber = (from) => {
    // Eliminar el sufijo '@c.us' y luego el prefijo '549'
    return from.replace('@c.us', '');
};
const checkPhoneExists = (phoneNumber) => {
    return new Promise((resolve, reject) => {
        const cleanedPhoneNumber = phoneNumber.slice(3)

        const query = `SELECT contactos.Nombre, empresas.Empresa, fiscal.NroImpuesto1 AS CUIT, direccionescorreo.Direccion as Correo, if(info.Campo6='','0',info.Campo6) AS Campo6
FROM contactos
JOIN telefonos ON telefonos.IDRef2 = contactos.IDContacto
JOIN empresas ON empresas.IDEmpresa=contactos.IDEmpresa
JOIN fiscal ON fiscal.IDRef=empresas.IDEmpresa
LEFT JOIN info ON info.IDRef=empresas.idempresa
LEFT JOIN direccionescorreo ON direccionescorreo.IDref=contactos.IDContacto
WHERE telefonos.Numero= ? OR telefonos.Numero= ? `;
        connection2.query(query, [cleanedPhoneNumber, phoneNumber], (error, results) => {
            if (error) {
                reject(error);
            } else {
                if (results.length > 0) {
                    // Retorna los datos relevantes si el teléfono existe
                    resolve({
                        exists: true,
                        nombre: results[0].Nombre,
                        empresa: results[0].Empresa,
                        cuit: results[0].CUIT,
                        correo: results[0].Correo,
                        campo6: results[0].Campo6,
                    });
                } else {
                    // Si no existe
                    resolve({ exists: false });
                }
            }
        });
    });
};


const formatearNumero = (numero) => {
    // Limpiar el número eliminando caracteres no numéricos
    let numeroLimpio = numero.replace(/\D/g, ''); // Solo deja los dígitos

    // Verifica si el número tiene la longitud correcta
    if (numeroLimpio.length === 10) {
        // Si es un número de 10 dígitos, agregar el código de país
        numeroLimpio = '54' + numeroLimpio;
    } else if (numeroLimpio.length === 11) {
        // Si es un número de 11 dígitos, verificar si empieza con '15' y agregar el código
        if (numeroLimpio.startsWith('15')) {
            numeroLimpio = '54' + numeroLimpio.slice(2); // Eliminar el '15' y agregar '54'
        } else {
            numeroLimpio = '54' + numeroLimpio; // Solo agregar el '54'
        }
    } else if (numeroLimpio.length === 13) {
        // Si ya tiene el código de país, solo asegurarse de que esté en el formato correcto
        if (!numeroLimpio.startsWith('54')) {
            numeroLimpio = '54' + numeroLimpio; // Asegúrate de que tenga el código de país
        }
    }

    // Retornar el número en el formato necesario
    return `${numeroLimpio}@c.us`;
};
let inactivityTimer;

const userState = new Map();

const insertLog = (log, numero, nombre, empresa) => {
    let posicion = '';
    console.log("viene de ", log)
    switch (log) {
        case 'A':
            posicion = 'Estado de Mis Pedidos'
            break;
        case 'B':
            posicion = 'Mis Facturas Pendientes'
            break;
        case 'C':
            posicion = 'Precio, Disponibilidad e Info de Productos'
            break;
        case 'D':
            posicion = 'Necesito que un Asesor me Contacte'
            break;
        case 'E':
            posicion = 'Datos Bancarios, CUIT, CBU, etc'
            break;
        case 'F':
            posicion = 'Ubicacion, Contacto, Horario Comercial'
            break;
        case 'G':
            posicion = 'Descarga Catalogos de nuestros Productos'
            break;
        case 'H':
            posicion = 'Capacitaciones'
            break;
        default:

    }

    const fechaActual = new Date();
    const fechaFormateada = `${fechaActual.getFullYear()}-${(fechaActual.getMonth() + 1).toString().padStart(2, '0')}-${fechaActual.getDate().toString().padStart(2, '0')} ${fechaActual.getHours().toString().padStart(2, '0')}:${fechaActual.getMinutes().toString().padStart(2, '0')}:${fechaActual.getSeconds().toString().padStart(2, '0')}`;


    const insertQuery = `INSERT INTO whatsapp_log (nota, numero, fecha, empresa, contacto) VALUES (?, ?, ?, ?, ?)`;

    // Ejecutar el insert con valores proporcionados
    connection2.query(insertQuery, [posicion, numero, fechaFormateada, empresa, nombre], (err, result) => {

        if (err) {
            console.error('Error al insertar en whatsapp_log:', err);
            return;
        }
        console.log(`Registro insertado en whatsapp_log:`, result);
    });
}

setInterval(() => {
    avisoPedido();
}, 10000);

function avisoPedido() {

    const query = `SELECT A.*, ifnull(if(a.idfactura='sin',a.total, B.saldo),a.total) AS 'saldo'
FROM
(SELECT fiscal.RazonSocial, pedidos.NroOrden AS 'oc', pedidos.RecID, 
pedidos.FechaCreacion, CAST(DATE_FORMAT(pedidos.FechaCreacion, '%d/%m/%Y') AS CHAR) AS 'Fecha', 
CONCAT(contactos.Nombre,' ',contactos.Apellido) AS 'Contacto', contactos.RecID AS 'idcontacto', 
telefonos.numero , pedidos.id, ifnull(facturas.recid,'sin') AS idfactura, ifnull(facturas.Total,pedidos.Total) AS total, pedidos.numero as 'nropedido', direccionescorreo.Direccion
FROM pedidos
LEFT JOIN fiscal ON fiscal.RecID=pedidos.IDFiscal
LEFT JOIN contactos ON contactos.IDContacto=pedidos.IDRef
LEFT JOIN direccionescorreo ON direccionescorreo.IDref=contactos.IDContacto
LEFT JOIN comercial ON comercial.IDRef=fiscal.IDRef
LEFT JOIN empresas ON empresas.idempresa=fiscal.IDRef
LEFT JOIN info ON info.IDRef=empresas.IDEmpresa
JOIN telefonos ON telefonos.IDRef2 = contactos.IDContacto AND telefonos.Tipo=0
LEFT JOIN facturas ON facturas.IDPedido=pedidos.RecID
WHERE pedidos.ESTADO=0
AND pedidos.fechacreacion >= '2024-10-14'
AND pedidos.EsCENARIO='Listo' AND fiscal.RazonSocial='DISTRITEC SA'
AND (info.campo7<>'SI' OR info.Campo7 IS NULL) 
AND NOT EXISTS (SELECT idpedido FROM pedidosavisados_whatsapp WHERE pedidosavisados_whatsapp.idpedido = pedidos.id)
GROUP BY pedidos.RecID
ORDER BY pedidos.FechaCreacion ASC) AS A
LEFT JOIN 
(SELECT (facturas.Total-sum(comprobantespagos.importe1)) AS 'Saldo', facturas.recid, 
if(facturas.NroMoneda=2,(sum(comprobantespagos.importe1)/monedacotizaciones.CotMoneda2),sum(comprobantespagos.importe1)) AS 'CotMoneda2'
FROM comprobantespagos 
LEFT JOIN facturas ON facturas.RecID=comprobantespagos.IDREF 
LEFT JOIN fiscal ON fiscal.RecID=facturas.IDFiscal 
LEFT JOIN recibos ON recibos.RecID=comprobantespagos.idtipo 
LEFT JOIN monedacotizaciones ON monedacotizaciones.RecID= comprobantespagos.IDCotizacionMoneda
WHERE facturas.Estado=0 AND (recibos.estado<>2 or recibos.estado is null) GROUP BY facturas.RecID) AS B
on A.idfactura = b.recid`;

    connection2.query(query, (err, results) => {
        if (err) {
            client.sendMessage(from, 'Error al realizar la consulta. Inténtalo de nuevo más tarde.');
            return; // Salir si hay un error
        }

        if (results.length > 0) {
            // Iterar sobre cada resultado para enviar mensajes
            results.forEach(row => {
                // Aquí se realiza la segunda consulta para obtener los detalles del pedido
                const queryDetalle = `SELECT pedidositems.codigo, pedidositems.descripcion, pedidositems.cantidad, pedidositems.ImporteUnitario1 
FROM pedidositems 
JOIN pedidos ON pedidos.RecID=pedidositems.IDPedido
WHERE pedidos.id=${row.id}`;

                connection2.query(queryDetalle, (errDetalle, resultsDetalle) => {
                    if (errDetalle) {
                        console.error(`Error al obtener los detalles del pedido ${row.RecID}: ${errDetalle}`);
                        return;
                    }

                    // Formar el mensaje con los detalles del pedido
                    let responseMessage = `*Hola 👋🏻 ${row.Contacto}*, nos contactamos de la firma Distritec S.A.\n` +
                        `Queriamos avisarte que tu pedido está *LISTO* 🟢\n` +
                        `*Nro:* ${row.nropedido}\n` +
                        `*Fecha:* ${row.Fecha}\n` +
                        `*Total:* ${formatCurrency(row.total)}\n` +
                        `*Saldo:* ${formatCurrency(row.saldo)}\n\n` +
                        (row.NroOrden ? `*OC:* ${row.NroOrden}\n\n` : "") +
                        `¿Querés que te enviemos la factura? Una vez que selecciones una opción, finalizara el chat.\n\n` +
                        `A) Solicito la factura por acá mismo.\n` +
                        (row.Direccion ? `B) Solicito la factura al correo ${row.Direccion}.\n` : ``) +
                        (row.Direccion ? `C) Ir al menú principal\n\n` : `B) Ir al menú principal\n\n`) +
                        `------------------------\n` +
                        `*Detalles del pedido:*\n\n`;

                    // Agregar los detalles del pedido al mensaje
                    resultsDetalle.forEach(item => {
                        responseMessage += `*Código:* ${item.codigo}\n*Descripción:* ${item.descripcion}\n*Cant:* ${item.cantidad}\n *Precio:* ${formatCurrency(item.ImporteUnitario1)}\n\n`;
                    });

                    // Enviar el mensaje al cliente
                    client.sendMessage((row.numero + '@c.us'), responseMessage)
                        .then(() => {
                            console.log(`Mensaje enviado a ${row.Contacto}: ${responseMessage}`);

                            // Actualizar el estado del usuario para esperar una respuesta al aviso de pedido
                            // userState.set(row.numero, 'waiting_for_invoice_option');
                            userState.set(row.numero, {
                                status: 'waiting_for_invoice_option',
                                email: row.Direccion,
                                pedido: row.nropedido,
                                RazonSocial: row.RazonSocial

                            });

                            const fechaActual = new Date();
                            const fechaFormateada = `${fechaActual.getFullYear()}-${(fechaActual.getMonth() + 1).toString().padStart(2, '0')}-${fechaActual.getDate().toString().padStart(2, '0')} ${fechaActual.getHours().toString().padStart(2, '0')}:${fechaActual.getMinutes().toString().padStart(2, '0')}:${fechaActual.getSeconds().toString().padStart(2, '0')}`;

                            // Consulta para insertar en la tabla pedidosavisados_whatsapp
                            const insertQuery = `INSERT INTO pedidosavisados_whatsapp (idpedido, fecha) VALUES (${row.id}, '${fechaFormateada}')`;

                            // Ejecutar el insert
                            connection2.query(insertQuery, (err, result) => {
                                if (err) {
                                    console.error(`Error al insertar en pedidosavisados_whatsapp para el pedido ${row.RecID}: ${err}`);
                                    return;
                                }
                                console.log(`Registro insertado en pedidosavisados_whatsapp para el pedido ${row.RecID}`);
                            });
                        })
                        .catch(error => {
                            console.error(`Error al enviar mensaje a ${row.Contacto}: ${error}`);
                        });
                });
            });
        } else {
            // client.sendMessage(from, 'No tienes pedidos listos en este momento.');
        }
    });
};


const vendedorAgustin = '5491164732532@c.us';
const vendedorLucas = '5491145365462@c.us';
const vendedores = [vendedorAgustin, vendedorLucas];

const vCardAgusti = `
BEGIN:VCARD\nVERSION:3.0\nFN:Ventas Distritec\nTEL;TYPE=CELL:+5491145365462\nEND:VCARD`
const vCardLucas = `
BEGIN:VCARD
VERSION:3.0
FN:Ventas Distritec
TEL;TYPE=CELL:+5491145365462
END:VCARD`;

function obtenerSaludo() {
    const hora = new Date().getHours(); // Obtiene la hora actual (0-23)

    if (hora >= 6 && hora < 12) {
        return "Buenos días";
    } else if (hora >= 12 && hora < 18) {
        return "Buenas tardes";
    } else {
        return "Buenas noches";
    }
}

// Función para manejar la conversación
const handleConversation = async (message, obviar) => {
    const from = message.from;
    const userMessage = obviar ? '' : message.body;

    const chatId = message.from.replace('@c.us', '');
    const userResponse = message.body.trim().toUpperCase();
    const userStateInfo = userState.get(chatId);
    console.log("ESTATUS:", userStateInfo?.status)
    if (userStateInfo?.status === 'waiting_for_invoice_option') {
        if (userResponse === 'A') {
            await client.sendMessage(message.from, 'Factura solicitada correctamente ✅, a la brevedad un asesor te la estara enviando por este medio.');
            await sendEmail('cgomez@distritec.com.ar', `<p>Enviar la factura al Whatsapp: ${chatId}, PEDIDO Nº: ${userStateInfo.pedido}</p>`);
            userState.set(chatId, '');
            resetConversation(from);
            conversationState[from].step = 'start';
        } else if (userResponse === 'B') {
            await client.sendMessage(message.from, 'Factura solicitada correctamente ✅, a la brevedad un asesor te la estara enviando al correo.');
            await sendEmail('cgomez@distritec.com.ar', `<p>Enviar la factura al correo: ${userStateInfo.email}, PEDIDO Nº: ${userStateInfo.pedido}</p>`);
            userState.set(chatId, '');
            resetConversation(from);
            conversationState[from].step = 'start';
        } else if (userResponse === 'C') {
            userState.set(chatId, '');
            handleConversation(message)
        }
        else {
            client.sendMessage(chatId, 'Por favor, responde con A o B para elegir cómo quieres recibir tu factura, responde C para finalizar el chat');
        }
    } else {
        function resetChat() {
            conversationState = {};
            client.sendMessage(from, 'Finalizo este chat por inactividad 😴. Pero vuelve cuando quieras. Te estaré esperando. 😉');
        }
        clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(resetChat, 10 * 60 * 1000); // 10 minuto



        const phoneNumber = extractPhoneNumber(from);

        if (!conversationState[from] || !conversationState[from].cuit) {
            const phoneData = await checkPhoneExists(phoneNumber);

            // Si el número no está en la base de datos, enviar un mensaje de error y detener la ejecución
            if (!phoneData.exists) {
                client.sendMessage(from, "Error: Este número no está registrado en nuestro sistema.");
                return; // Detener la ejecución si el número no existe
            }

            // Guardar los datos en el estado de la conversación para no consultar de nuevo
            conversationState[from] = {
                ...conversationState[from],
                cuit: phoneData.cuit,
                nombre: phoneData.nombre,
                empresa: phoneData.empresa,
                correo: phoneData.correo,
                campo6: phoneData.campo6,
                inicializado: false
            };
        }

        // Inicializa el estado de conversación si no existe
        if (!conversationState[from]) {
            resetConversation(from);
        }

        switch (conversationState[from].step) {

            case 'start':
                if (conversationState[from].inicializado === false) {
                    await client.sendMessage(from, `👋 ${obtenerSaludo()} *${conversationState[from].nombre} (Crisoft)*, gracias por contactarme. Intentaré ayudarte con lo que estás buscando en Distritec.`);
                    conversationState[from].inicializado = true
                }


                await client.sendMessage(from, `Elegi una opción:\n\nA) Estado de Mis Pedidos\nB) Mis Facturas Pendientes\nC) Precio, Disponibilidad e Info de Productos\nD) Necesito que un Asesor me Contacte\nE) Datos Bancarios, CUIT, CBU, etc.\nF) Ubicación, Contacto, Horario Comercial\nG) Descargá Catálogos de nuestros Productos\nH) Capacitaciones\n\nEscribe 'Z' para volver atrás en cualquier momento.`);

                conversationState[from].step = 'main_menu';
                break;

            case 'main_menu':

                insertLog(userMessage.toUpperCase(), from, conversationState[from].nombre, conversationState[from].empresa);

                if (userMessage.toUpperCase() === 'A') {
                    conversationState[from].step = 'pedidos';
                    conversationState[from].prev = 'principal';
                    handleConversation(message)
                } else if (userMessage.toUpperCase() === 'C') {
                    client.sendMessage(from, "Coloca el codigo del producto con un mínimo de 6 dígitos\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = 'precio_producto';
                    // client.sendMessage(from, "Elige una de las opciones:\n1) Buscar por código\n2) Buscar en el menu(próximamente)\n\nEscribe '0' para volver atrás.");
                    // conversationState[from].step = 'opciones_productos_menu';
                } else if (userMessage.toUpperCase() === 'F') {
                    async function sendLocation() {

                        await client.sendMessage(from, `Domicilio: Av. del Libertador General San Martín (Av.85) Nro. 1113, San Martin, Pcia de Buenos Aires.\nDías y Horarios: lunes a viernes de 8:00 a 17:00 hs\nTeléfono: 11 4754-6000\nE-Mail: consultas@distritec.com.ar\nNuestra WEB: https://www.distritec.com.ar/`);
                        const location = new Location(-34.5847779, -58.5279056, { description: 'description of location' });
                        await client.sendMessage(from, location, { caption: "" });
                        await client.sendMessage(from, `Escribe 'Z' para volver atrás en cualquier momento.`);
                        conversationState[from].step = 'start';
                        //handleConversation(message)
                    }
                    sendLocation();


                } else if (userMessage.toUpperCase() === "B") {
                    client.sendMessage(from, "Estamos buscando las facturas pendientes... ⏳");
                    conversationState[from].step = 'facturas';
                    handleConversation(message)
                }
                else if (userMessage.toUpperCase() === "D") {
                    async function sendVendedor() {
                        const messageToVendedor = `El cliente *${conversationState[from].nombre}* de la firma *${conversationState[from].empresa}* quiere que lo contactemos, su whatsapp es: *+${from.replace('@c.us', '')}*`;
                        const vendedorAlAzar = vendedores[Math.floor(Math.random() * vendedores.length)];
                        await client.sendMessage(vendedorAlAzar, messageToVendedor);



                        await client.sendMessage(from, "Un asesor se contactará pronto contigo en horario comercial. Igualmente te voy pasando el contacto de nuestro Whatsapp de Ventas por si prefieres agendarlo o contactarlo vos\n\nEscribe 'Z' para volver atrás.");

                        try {
                            // Crea un contacto
                            const contact = await client.getContactById(vendedorAlAzar); // Reemplaza con el número correcto

                            // Envía el contacto al chat
                            await message.getChat().then(chat => {
                                chat.sendMessage(contact);
                            });

                            console.log('Contacto enviado correctamente.');
                        } catch (err) {
                            console.error('Error al enviar el contacto:', err);
                        }

                        conversationState[from].step = 'start';

                    }
                    sendVendedor()

                } else if (userMessage.toUpperCase() === "E") {
                    // client.sendMessage(from, `*DATOS BANCARIOS*\n*BANCO ICBC*\nCTA CTE en PESOS Nro. 0523-02001176-94\nSUCURSAL 523 - SAN MARTIN\n*CBU: 01505238 02000001176942*\n*ALIAS: DISTRITEC-ICBC*\nCuit 30-62939535-7\n\nEscribe '0' para volver atrás.`);

                    const media1 = MessageMedia.fromFilePath('./files/CBU.pdf'); // Reemplaza con la ruta de tu imagen
                    const texto1 = 'Adjunto nuestro CBU correspondiente al banco ICBC';
                    await client.sendMessage(from, media1, { caption: texto1 });
                    await client.sendMessage(from, `Nuestro *ALIAS*:`);
                    await client.sendMessage(from, `DISTRITEC-ICBC`);
                    await client.sendMessage(from, `Escribe 'Z' para volver atrás en cualquier momento.`);
                    conversationState[from].step = 'start';
                    // handleConversation(message)
                }
                else if (userMessage.toUpperCase() === "G") {
                    // await client.sendMessage(from, `🔸 *Productos MiCRO*\nhttps://www.distritec.com.\u200Bar/micro-automacion/\n🔸 *Válvulas a solenoide JEFFERSON*\nhttps://www.distritec.com.\u200Bar/jefferson/\n🔸 *Filtros y Purgadores DRECAF*\nhttps://www.distritec.com.\u200Bar/decraf/\n🔸 *Productos Hidráulicos YUKEN*\nhttps://www.distritec.com.\u200Bar/hidraulica-yuken/\n🔸 *Centrales Hidráulicas PRAYCO*\nhttps://www.distritec.com.\u200Bar/producto/centrales-hidraulicas/\n🔸 *Cilindros Hidráulicos Normalizados PRAYCO*\nhttps://www.distritec.com.\u200Bar/wp-content/uploads/2020/05/cilindroshidraulicos.pdf\n🔸 *Cilindros Hidráulicos Compactos PRAYCO*\nhttps://www.distritec.com.\u200Bar/wp-content/uploads/2020/08/cilindros_compactos.pdf\n🔸 *Carros y Bandejas para el Filtrado de Aceite PRAYCO*\nhttps://www.distritec.com.\u200Bar/wp-content/uploads/2020/08/unidades_by-pass.pdf\n🔸 *Productos en Distritec (elige el catálogo que necesites)*\nhttps://www.distritec.com.\u200Bar/productos/\n\nEscribe 'Z' para volver atrás en cualquier momento.`);

                    await client.sendMessage(from, `🔸 *Web DISTRITEC*\nhttps://www.distritec.com.ar\n🔸 *Productos MiCRO*\nhttps://www.distritec.com.ar/micro-automacion/\n🔸 *Válvulas a solenoide JEFFERSON*\nhttps://www.distritec.com.ar/jefferson/\n🔸 *Filtros y Purgadores DRECAF*\nhttps://www.distritec.com.ar/decraf/\n🔸 *Productos Hidráulicos YUKEN*\nhttps://www.distritec.com.ar/hidraulica-yuken/\n🔸 *Centrales Hidráulicas PRAYCO*\nhttps://www.distritec.com.ar/producto/centrales-hidraulicas/\n🔸 *Cilindros Hidráulicos Normalizados PRAYCO*\nhttps://www.distritec.com.ar/wp-content/uploads/2020/05/cilindroshidraulicos.pdf\n🔸 *Cilindros Hidráulicos Compactos PRAYCO*\nhttps://www.distritec.com.ar/wp-content/uploads/2020/08/cilindros_compactos.pdf\n🔸 *Carros y Bandejas para el Filtrado de Aceite PRAYCO*\nhttps://www.distritec.com.ar/wp-content/uploads/2020/08/unidades_by-pass.pdf\n🔸 *Productos en Distritec (elige el catálogo que necesites)*\nhttps://www.distritec.com.ar/productos/\n\nEscribe 'Z' para volver atrás en cualquier momento.`);

                    conversationState[from].step = 'start';
                    //handleConversation(message)
                }
                else if (userMessage.toUpperCase() === "H") {
                    client.sendMessage(from, `Te paso los links para que descargues info de todos los cursos disponibles.\n\n*ONLINE 🖥️*\n*Seminario Hidráulica Básica*\nhttps://www.distritec.com.ar/capacitacion-seminario-hidraulica-basica/\n*Seminario Neumática Básica*\nhttps://www.distritec.com.ar/capacitacion-seminario-neumatica-basica/\n\n*PRESENCIALES 👨🏻👨🏻‍🏫*\n*Automatización Electroneumática Industrial*\nhttps://www.distritec.com.ar/automatizacion-electroneumatica-industrial/\n*Introducción a la Neumática y sus Componentes*\nhttps://www.distritec.com.ar/introduccion-a-la-neumatica-y-sus-componentes/\n*Hidráulica Básica*\nhttps://www.distritec.com.ar/hidraulica-basica/\n\nEscribe 'Z' para volver atrás.`);
                    conversationState[from].step = 'start';
                }
                else if (userMessage.toUpperCase() === "DISTRITEC2024") {
                    let nombre;
                    if (from === Jorge || from === Cristian) {
                        client.sendMessage(from, `Bienvenido Jorge, para obtener el listado escribe la fecha desde y hasta con el formato dd-mm-yyyy dd-mm-yyyy`)
                        conversationState[from].step = 'descarga_excel';
                    } else {
                        client.sendMessage(from, `No tenes los permisos para operar esta opción`)
                    }
                }
                else if (userMessage === "0") {

                }
                else {
                    client.sendMessage(from, "Opción no válida");
                }
                break;

            case 'facturas':
                const queryFacturas = `SELECT a.factura as 'Factura', 
                    CAST(DATE_FORMAT(a.fecha, '%d/%m/%Y') AS CHAR) as 'FechaEmision', 
                    CAST(DATE_FORMAT(a.vto, '%d/%m/%Y') AS CHAR) as 'FechaVencimiento', 
                    IF(a.tipo=1,-ABS(a.importe),a.importe2) AS 'Importe', 
                    IF(a.tipo=1,-ABS(a.importe2 - IFNULL(b.Saldo,0)), (a.importe2 - IFNULL(b.Saldo,0))) AS 'Saldo', 
                    a.estado as 'Estado', 
                    a.Moneda, 
                    a.id,a.recid, a.razonsocial
                FROM 
                (SELECT fiscal.RazonSocial, 
                    CONVERT(CONCAT(LPAD(talonarios.NroSucursal,5,'0'), '-', LPAD(facturas.Numero,8,'0')),CHAR) as 'Factura', 
                    DATE(facturas.FechaCreacion) AS 'Fecha', 
                    DATE(facturas.FechaVencimiento) AS 'Vto', 
                    facturas.Total AS 'Importe', 
                    facturas.RecID, 
                    IF(facturas.NroMoneda=1,'$','u$s') AS 'Moneda', 
                    monedacotizaciones.CotMoneda2, 
                    IF(facturas.NroMoneda=1, facturas.total, (monedacotizaciones.CotMoneda2 * facturas.total)) AS 'Importe2', 
                    IF(facturas.FechaVencimiento<CURDATE(),'Vencido','A Vencer') AS 'Estado', 
                    facturas.Tipo,  
                    facturas.ID
                FROM facturas 
                LEFT JOIN fiscal ON fiscal.recid=facturas.IDFiscal 
                LEFT JOIN talonarios ON talonarios.RecID=facturas.IDTalonario 
                LEFT JOIN monedacotizaciones ON monedacotizaciones.RecID=facturas.IDCotizacionMoneda 
                WHERE facturas.Estado=0 AND facturas.total>10 AND fiscal.NroImpuesto1= ? and 
                    facturas.FechaCreacion >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)) AS A 
                LEFT JOIN 
                (SELECT sum(comprobantespagos.importe1) AS 'Saldo', facturas.recid, 
                if(facturas.NroMoneda=2,(sum(comprobantespagos.importe1)/monedacotizaciones.CotMoneda2),sum(comprobantespagos.importe1)) AS 'CotMoneda2'
                FROM comprobantespagos 
                LEFT JOIN facturas ON facturas.RecID=comprobantespagos.IDREF 
                LEFT JOIN fiscal ON fiscal.RecID=facturas.IDFiscal 
                LEFT JOIN recibos ON recibos.RecID=comprobantespagos.idtipo 
                LEFT JOIN monedacotizaciones ON monedacotizaciones.RecID= comprobantespagos.IDCotizacionMoneda
                WHERE facturas.Estado=0 and (recibos.estado<>2 or recibos.estado is null) GROUP BY facturas.RecID) B 
                ON A.recid=B.recid 
                WHERE (a.importe2- ifnull(b.Saldo,0)>'10') 
                ORDER BY a.razonsocial asc`;

                connection2.query(queryFacturas, [conversationState[from].cuit], (err, results) => {
                    if (err) {
                        client.sendMessage(from, 'Error al realizar la consulta. Inténtalo de nuevo más tarde.');
                    } else if (results.length > 0) {
                        // Almacenar los pedidos en el estado
                        conversationState[from].facturas = results;

                        let saldo = 0;
                        let saldo_novencido = 0;
                        let saldo_vencido = 0;

                        // Generar la lista numerada de pedidos
                        const items = results.map((row, index) => {
                            saldo += row.Saldo;
                            if (row.Estado === "Vencido") {
                                saldo_vencido += row.Saldo;
                            } else {
                                saldo_novencido += row.Saldo;
                            }
                            const letter = String.fromCharCode(65 + index); // 65 es el código ASCII de 'A'

                            return `${letter})\n` +
                                `*N° Factura:* ${row.Factura}\n` +
                                `*Fecha Emision:* ${row.FechaEmision}\n` +
                                `*Fecha Venc.:* ${row.FechaVencimiento}\n` +
                                `*Importe:* ${row.Moneda}${formatCurrency2(row.Importe)}\n` +
                                `*Saldo:* ${row.Moneda}${formatCurrency2(row.Saldo)}\n` +
                                `*Estado:* ${row.Estado} ${row.Estado === 'Vencido' ? "🔴" : "🟢"}\n` +
                                `------------------------`;
                        }).join('\n');

                        // Construir el mensaje final
                        let responseMessage = `*Estas son tus facturas pendientes:*\n` +
                            `⚪ *Saldo:* ${results[0].Moneda}${formatCurrency2(saldo)}\n` +
                            `🟢 *Saldo a vencer:* ${results[0].Moneda}${formatCurrency2(saldo_novencido)}\n` +
                            `🔴 *Saldo vencido:* ${results[0].Moneda}${formatCurrency2(saldo_vencido)}\n\n` +
                            `Escribe *DESCARGAR* si deseas recibir el detalle en PDF\n\n` +
                            items;

                        client.sendMessage(from, responseMessage);
                        conversationState[from].facturas = results;
                        conversationState[from].step = 'detalle_factura';

                    } else {
                        client.sendMessage(from, "No tienes facturas pendientes. \n\nEscribe 'Z' para volver atrás.");
                        conversationState[from].step = 'start';
                    }
                });

                break;

            case 'detalle_factura':
                if (userMessage.toUpperCase() === 'Z') {
                    conversationState[from].step = 'start';
                    handleConversation(message);
                } else if (userMessage.toUpperCase() === 'DESCARGAR') {
                    client.sendMessage(from, "Generando PDF ⌛");
                    const facturas = conversationState[from].facturas;

                    let saldo = 0;
                    let saldo_novencido = 0;
                    let saldo_vencido = 0;

                    // Construir contenido HTML para el PDF
                    const tableRows = facturas.map((row) => {
                        saldo += row.Saldo;
                        if (row.Estado === "Vencido") {
                            saldo_vencido += row.Saldo;
                        } else {
                            saldo_novencido += row.Saldo;
                        }
                        const estadoColor = row.Estado === "Vencido" ? "vencido" : "avencer"; // Clases CSS
                        return `
                            <tr>
                                <td>${row.Factura}</td>
                                <td>${row.FechaEmision}</td>
                                <td>${row.FechaVencimiento}</td>
                                <td>${row.Moneda}${formatCurrency2(row.Importe)}</td>
                                <td>${row.Moneda}${formatCurrency2(row.Saldo)}</td>
                                <td class="${estadoColor}">${row.Estado}</td>
                            </tr>`;
                    }).join('');

                    const htmlContent = `
                    <html>
                        <head>
                            <style>
                                body {
                                    font-family: Arial, sans-serif;
                                    margin: 20px;
                                    line-height: 1.6;
                                }
                                h1 {
                                    color: #333;
                                    text-align: center;
                                     margin:0;
                                    padding:0
                                }
                                h2 {
                                    color: #333;
                                    text-align: center;
                                }
                                h3 {
                                    color: #333;
                                    text-align: end;
                                    margin:0;
                                    padding:0
                                }
                                table {
                                    width: 100%;
                                    border-collapse: collapse;
                                    margin-top: 20px;
                                }
                                th, td {
                                    border: 1px solid #ddd;
                                    padding: 10px;
                                    text-align: left;
                                }
                                th {
                                    background-color: #f4f4f4;
                                }
                                tr:nth-child(even) {
                                    background-color: #f9f9f9;
                                }
                                tr:hover {
                                    background-color: #f1f1f1;
                                }
                                .vencido {
                                    color: red;
                                    font-weight: bold;
                                }
                                .avencer {
                                    color: green;
                                    font-weight: bold;
                                }
                                p {
                                    margin: 10px 0;
                                }
                            </style>
                        </head>
                        <body>
                            <h3>Fecha Generación: ${hoy}</h3>
                            <h1>Facturas Pendientes</h1>
                            <h2>${facturas[0].razonsocial}</h2>
                            <p><strong>Saldo Total:</strong> ${facturas[0].Moneda}${formatCurrency2(saldo)}</p>
                            <p><strong>Saldo a Vencer:</strong> ${facturas[0].Moneda}${formatCurrency2(saldo_novencido)}</p>
                            <p><strong>Saldo Vencido:</strong> ${facturas[0].Moneda}${formatCurrency2(saldo_vencido)}</p>
                            <table>
                                <thead>
                                    <tr>
                                        <th>Factura</th>
                                        <th>Fecha Emisión</th>
                                        <th>Fecha Vencimiento</th>
                                        <th>Importe</th>
                                        <th>Saldo</th>
                                        <th>Estado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${tableRows}
                                </tbody>
                            </table>
                        </body>
                    </html>`;

                    // Generar el PDF con Puppeteer
                    // const browser = await puppeteer.launch();
                    const browser = await puppeteer.launch({
                        executablePath: 'C:/Users/administrador.DISTRITEC/Desktop/chrome-win/chrome.exe', // Ruta al archivo ejecutable de Chromium
                    });
                    const page = await browser.newPage();
                    await page.setContent(htmlContent);
                    const pdfPath = './files/facturas.pdf';
                    await page.pdf({ path: pdfPath, format: 'A4', landscape: true });
                    await browser.close();

                    console.log('PDF generado:', pdfPath);

                    // Enviar el PDF generado al usuario
                    const media = MessageMedia.fromFilePath(pdfPath);
                    await client.sendMessage(from, media, { caption: 'Aquí tienes tus facturas pendientes en formato PDF 📄' });


                } else {
                    // Convertir el mensaje del usuario en una letra mayúscula
                    const selectedLetter = userMessage.toUpperCase();
                    const selectedIndex = selectedLetter.charCodeAt(0) - 65; // Convertir A, B, C... en 0, 1, 2...

                    // Validar que la selección sea una letra válida dentro del rango de facturas disponibles
                    if (selectedIndex < 0 || selectedIndex >= conversationState[from].facturas.length) {
                        client.sendMessage(from, "Selección no válida. Por favor elige una letra válida.");
                    } else {
                        // Obtener el ID de la factura seleccionada
                        const selectedFactura = conversationState[from].facturas[selectedIndex];

                        // Realizar una consulta para obtener el detalle del pedido usando el ID de la factura
                        const detalleQuery = `SELECT facturasitems.codigo, facturasitems.cantidad, facturasitems.Descripcion, facturasitems.ImportePrecio1
                          FROM facturasitems 
                          JOIN facturas ON facturas.RecID = facturasitems.IDFactura
                          WHERE facturas.id = ?`;

                        connection2.query(detalleQuery, [selectedFactura.id], (err, detalleResults) => {
                            if (err) {
                                client.sendMessage(from, 'Error al consultar el detalle del pedido. Inténtalo de nuevo más tarde.');
                            } else if (detalleResults.length > 0) {
                                let detalleMessage = `*Detalle de la factura N° ${selectedFactura.Factura}:*\n\n` +
                                    detalleResults.map(row => {
                                        return `*Código:* ${row.codigo}\n` +
                                            `*Descripción:* ${row.Descripcion}\n` +
                                            `*Cantidad:* ${row.cantidad}\n` +
                                            `*Precio:* ${formatCurrency(row.ImportePrecio1)}\n` +
                                            `------------------------`;
                                    }).join('\n');
                                client.sendMessage(from, detalleMessage);
                            } else {
                                client.sendMessage(from, 'No se encontraron detalles para esta factura.');
                            }
                        });
                    }
                    conversationState[from].step = 'facturas';
                    conversationState[from].prev = 'detalle_facturas';

                }
                break;

            case 'pedidos':
                if (userMessage.toUpperCase() === 'A' && conversationState[from].prev !== 'principal') {
                    console.log("entra en case A " + conversationState[from].pedidoSeleccionado)
                    await client.sendMessage(from, 'Factura solicitada correctamente ✅, a la brevedad un asesor te la estara enviando por este medio.');
                    await sendEmail('cgomez@distritec.com.ar', `<p>Enviar la factura al Whatsapp: ${from.replace('@c.us', '')}, PEDIDO Nº: ${conversationState[from].pedidoSeleccionado}</p>`);
                    userState.set(from, '');
                    conversationState[from].prev = 'principal'
                    resetConversation(from);
                    conversationState[from].step = 'start';

                } else if (userMessage.toUpperCase() === 'B' && conversationState[from].prev !== 'principal') {
                    console.log("entra en case B " + conversationState[from].pedidoSeleccionado)
                    await client.sendMessage(from, 'Factura solicitada correctamente ✅, a la brevedad un asesor te la estara enviando al correo.');
                    await sendEmail('cgomez@distritec.com.ar', `<p>Enviar la factura al correo: ${conversationState[from].correo}, PEDIDO Nº: ${conversationState[from].pedidoSeleccionado}</p>`);
                    userState.set(from, '');
                    conversationState[from].prev = 'principal'
                    resetConversation(from);
                    conversationState[from].step = 'start';
                } else {

                    const query = `SELECT pedidos.numero, CAST(DATE_FORMAT(pedidos.fechacreacion, '%d/%m/%Y') AS CHAR) AS fecha, 
            CASE WHEN pedidos.estado = 0 THEN 
            CASE WHEN COALESCE(pedidos.escenario, '') = ''
            THEN 'PENDIENTE' 
            ELSE pedidos.escenario END
            WHEN pedidos.estado = 1 THEN 'ENTREGADO'
            WHEN pedidos.estado = 2 THEN 'ANULADO'
            ELSE ''
            END AS estado,
            pedidos.NroOrden, pedidos.Total
            FROM pedidos 
            JOIN fiscal ON fiscal.RecID = pedidos.IDFiscal 
            WHERE pedidos.Estado = 0 AND nroimpuesto1 = ?
            GROUP BY pedidos.RecID`;
                    connection2.query(query, [conversationState[from].cuit], (err, results) => {
                        if (err) {
                            client.sendMessage(from, 'Error al realizar la consulta. Inténtalo de nuevo más tarde.');
                        } else if (results.length > 0) {
                            // Almacenar los pedidos en el estado
                            conversationState[from].pedidos = results;


                            // Generar la lista numerada de pedidos
                            let responseMessage = `*Estos son tus pedidos pendientes:*\n\n` +
                                results.map((row, index) => {
                                    let icono;
                                    if (row.estado === "PARCIAL") {
                                        icono = "🟠"
                                    } else if (row.estado === "LISTO") {
                                        icono = "🟢"
                                    } else if (row.estado === "PENDIENTE") {
                                        icono = "🔴"
                                    }
                                    const letter = String.fromCharCode(65 + index); // 65 es el código ASCII de 'A'

                                    return `${letter})\n` +
                                        `*N° Pedido:* ${row.numero}\n` +
                                        `*Fecha:* ${row.fecha}\n` +
                                        (row.NroOrden ? `*Tu Nro de OC:* ${row.NroOrden}\n` : "") +
                                        `*TOTAL:* ${formatCurrency(row.Total)}\n` +
                                        `*Estado:* ${row.estado} ${icono}\n` +
                                        `------------------------\n\n`;
                                }).join('\n');
                            let combinacion = responseMessage + "Elije una Opción para ver mas detalles del Pedido\nEscribe 'Z' para volver atrás."
                            client.sendMessage(from, combinacion);
                            conversationState[from].step = 'detalle_pedido';

                        } else {
                            client.sendMessage(from, "No tienes pedidos pendientes. \n\nEscribe 'Z' para volver atrás.");
                            conversationState[from].step = 'start';
                        }
                    });

                }
                break;

            case 'detalle_pedido':
                if (userMessage.toUpperCase() === 'Z') {
                    conversationState[from].step = 'start';
                    handleConversation(message)

                } else {
                    // Convertir el mensaje del usuario en una letra mayúscula
                    const selectedLetter = userMessage.toUpperCase();
                    const selectedIndex = selectedLetter.charCodeAt(0) - 65; // Convertir A, B, C... en 0, 1, 2...

                    // Validar que la selección sea una letra válida dentro del rango de pedidos disponibles
                    if (selectedIndex < 0 || selectedIndex >= conversationState[from].pedidos.length) {
                        client.sendMessage(from, "Selección no válida. Por favor elige una letra válida.");
                    } else {
                        // Obtener el pedido seleccionado
                        const selectedPedido = conversationState[from].pedidos[selectedIndex];

                        // Realizar una consulta para obtener el detalle del pedido
                        const detalleQuery = `SELECT pedidos.Numero as NumeroPed, pedidos.NroOrden, CAST(DATE_FORMAT(pedidos.FechaCreacion, '%d/%m/%Y') AS CHAR) as FechaCreacion, pedidos.Total, pedidositems.codigo, pedidositems.cantidad, IF(pedidositems.Escenario='', '0', pedidositems.Escenario) AS separado, 
pedidositems.descripcion, pedidositems.ImporteUnitario1 AS preciounitario, pedidositems.ImportePrecio1 AS preciototal, direccionescorreo.Direccion
                        FROM pedidositems
                        LEFT JOIN pedidos ON pedidos.recid = pedidositems.idpedido
                        LEFT JOIN contactos ON contactos.IDContacto=pedidos.IDRef
								LEFT JOIN direccionescorreo ON direccionescorreo.IDref=contactos.IDContacto
                        WHERE pedidos.numero = ?`;

                        connection2.query(detalleQuery, [selectedPedido.numero], (err, detalleResults) => {
                            if (err) {
                                client.sendMessage(from, 'Error al consultar el detalle del pedido. Inténtalo de nuevo más tarde.');
                            } else if (detalleResults.length > 0) {
                                const detalle = detalleResults[0];
                                let detalleMessage = `*Detalle del pedido N° ${detalle.NumeroPed}*\n` +
                                    (detalle.NroOrden && detalle.NroOrden !== '' ? `*OC:* ${detalle.NroOrden}\n` : '') +
                                    `*Fecha:* ${detalle.FechaCreacion}\n` +
                                    `*Total:* ${(formatCurrency(detalle.Total))}\n\n`;
                                console.log(detalleMessage);
                                // Generar el detalle de los productos
                                let detalleProductos = detalleResults.map(row => {
                                    return `*Código:* ${row.codigo}\n` +
                                        `*Descripción:* ${row.descripcion}\n` +
                                        `*Cantidad:* ${row.separado}/${row.cantidad} ${row.cantidad === parseInt(row.separado) ? "✅" : "❌"}\n` +
                                        `*Importe Unitario:* ${formatCurrency(row.preciounitario)}\n` +
                                        `*Importe Total:* ${formatCurrency(row.preciototal)}\n` +
                                        `------------------------\n\n`;
                                }).join('\n'); // Unir los detalles con saltos de línea

                                let solicitarMessage = `¿Querés que te enviemos la factura? Una vez que selecciones una opción, finalizara el chat.\n` +
                                    `A) Solicito la factura por acá mismo.\n` +
                                    (detalle.Direccion ? `B) Solicito la factura al correo ${conversationState[from].correo}.\n` : ``)

                                conversationState[from].pedidoSeleccionado = detalle.NumeroPed
                                // Combinar mensajes
                                let combinacion = detalleMessage + detalleProductos + solicitarMessage + "\nEscribe 'Z' para volver atrás.";

                                // Enviar el mensaje
                                client.sendMessage(from, combinacion);
                            } else {
                                client.sendMessage(from, 'No se encontraron detalles para este pedido.');
                            }
                        });
                    }

                    conversationState[from].step = 'pedidos';
                    conversationState[from].prev = 'detalle_pedido';

                }
                break;

            case 'opciones_productos_menu':
                if (userMessage === '1') {

                    client.sendMessage(from, "Coloca el codigo del producto\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = 'precio_producto';

                } else if (userMessage === '222') {
                    conversationState[from].step = 'start';
                    handleConversation(message)

                    // client.sendMessage(from, "Elegi una opción:\n1)Neumática\n2)Hidráulica\n3)Fluidos\n\nEscribe '0' para volver atrás.");
                    // conversationState[from].step = 'detalle_productos_menu';

                } else if (userMessage.toUpperCase() === 'Z') {
                    console.log("entra en si cumple 1 sola")
                    conversationState[from].step = 'start';
                    handleConversation(message)
                }
                else {
                    client.sendMessage(from, "Opción no válida.\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = 'start';

                }
                break;

            case 'detalle_productos_menu':
                if (userMessage === '1') {
                    client.sendMessage(from, "Elegi una opción:\n1)Cilindros\n2)Válvulas\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = 'detalle_productos_menu_1';
                    conversationState[from].previousStep = 'opciones_productos_menu'; // Define el paso anterior
                } else if (userMessage.toUpperCase() === 'Z') {
                    conversationState[from].step = 'opciones_productos_menu';
                    client.sendMessage(from, "1)Buscar por código\n2)Buscar en el menu\n\nEscribe 'Z' para volver atrás.");
                } else {
                    client.sendMessage(from, "Opción no válida. Elige:\n1) Número de pedido\n2) Con mi CUIT y Token\n\nEscribe 'Z' para volver atrás.");
                }
                break;

            case 'detalle_productos_menu_1':
                if (userMessage === '1') {
                    client.sendMessage(from, "Elegi una opción:\n1)Doble Efecto\n2)Simple Efecto\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = '';
                    conversationState[from].previousStep = 'detalle_productos_menu'; // Define el paso anterior
                } else if (userMessage === '2') {
                    client.sendMessage(from, "Elegi una opción:\n1)Neumáticas\n2)Electricas\n3)Manuales\n4)Mecánicas\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = '';
                    conversationState[from].previousStep = 'detalle_productos_menu'; // Define el paso anterior
                }
                else {
                    client.sendMessage(from, "Opción no válida. Elige:\n1) Número de pedido\n2) Con mi CUIT y Token\n\nEscribe 'Z' para volver atrás.");
                }
                break;


                if (userMessage === '1') {
                    client.sendMessage(from, "Indica tu número de pedido para consultar el estado:\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = 'numero_pedido';
                    conversationState[from].previousStep = 'pedido_menu'; // Define el paso anterior
                } else if (userMessage === '2') {
                    client.sendMessage(from, "Indica tu CUIT con guiones, seguido de una coma y luego la Token:\n\nEscribe 'Z' para volver atrás.");
                    conversationState[from].step = 'cuit_contrasena';
                    conversationState[from].previousStep = 'pedido_menu'; // Define el paso anterior
                } else if (userMessage.toUpperCase() === 'Z') {
                    conversationState[from].step = 'main_menu';
                    client.sendMessage(from, "pedido menu");
                } else {
                    client.sendMessage(from, "Opción no válida. Elige:\n1) Número de pedido\n2) Con mi CUIT y Token\n\nEscribe 'Z' para volver atrás.");
                }
                break;

            case 'numero_pedido':
                if (userMessage.toUpperCase() === 'Z') {
                    conversationState[from].step = 'pedido_menu';
                    client.sendMessage(from, "Para buscar el estado de tu pedido elige cómo:\n1) Número de pedido\n2) Con mi CUIT y Token\n\nEscribe 'Z' para volver atrás.");
                } else {
                    const query = `SELECT
CASE WHEN pedidos.estado = 0 THEN 
CASE WHEN COALESCE(pedidos.escenario, '') = ''
THEN 'PENDIENTE' 
ELSE pedidos.escenario END
WHEN pedidos.estado = 1 THEN 'ENTREGADO'
WHEN pedidos.estado = 2 THEN 'ANULADO'
ELSE ''
END AS estado
FROM pedidos WHERE numero = ?`;
                    connection2.query(query, [userMessage], (err, results) => {
                        let emoji;
                        if (err) {
                            client.sendMessage(from, 'Error al realizar la consulta. Inténtalo de nuevo más tarde.');
                            // resetConversation(from); // Reinicia la conversación
                            return;
                        }

                        if (results.length > 0) {
                            switch (results[0].estado) {
                                case "PENDIENTE":
                                    emoji = "⏳";
                                    break;
                                case "LISTO":
                                    emoji = "✅";
                                    break;
                                case "ENTREGADO":
                                    emoji = "📦";
                                    break;
                                case "PARCIAL":
                                    emoji = "⚠️";
                                    break;
                                case "ANULADO":
                                    emoji = "❌";
                                    break;
                                default:
                                    emoji = "";
                            }
                            client.sendMessage(from, `El estado de tu pedido es: *${results[0].estado}* ${emoji}`);
                        } else {
                            client.sendMessage(from, 'Número de pedido no encontrado.');
                        }
                        // resetConversation(from); // Reinicia la conversación
                    });
                }
                break;

            case 'cuit_contrasena':
                console.log("entra en contraseña")
                if (userMessage.toUpperCase() === 'Z') {
                    conversationState[from].step = 'pedido_menu';
                    client.sendMessage(from, "Para buscar el estado de tu pedido elige cómo:\n1) Número de pedido\n2) Con mi CUIT y Token\n\nEscribe 'Z' para volver atrás.");
                } else {
                    const query = `SELECT pedidos.numero, CAST(DATE_FORMAT(pedidos.fechacreacion, '%d/%m/%Y') AS CHAR) AS fecha, 
                                        CASE WHEN pedidos.estado = 0 THEN 
                                            CASE WHEN COALESCE(pedidos.escenario, '') = ''
                                            THEN 'PENDIENTE' 
                                            ELSE pedidos.escenario END
                                        WHEN pedidos.estado = 1 THEN 'ENTREGADO'
                                        WHEN pedidos.estado = 2 THEN 'ANULADO'
                                        ELSE ''
                                        END AS estado,
                                        pedidos.NroOrden, pedidos.Total
                                   FROM pedidos 
                                   JOIN fiscal ON fiscal.RecID = pedidos.IDFiscal 
                                   WHERE pedidos.Estado = 0 AND nroimpuesto1 = ?
                                   GROUP BY pedidos.RecID`;
                    connection2.query(query, [conversationState[from].cuit], (err, results) => {
                        if (err) {
                            client.sendMessage(from, 'Error al realizar la consulta. Inténtalo de nuevo más tarde.');
                        } else if (results.length > 0) {
                            // Formatear la respuesta
                            let responseMessage = `*Estos son tus pedidos pendientes3:*\n\n` + // Título
                                results.map(row => {
                                    return `*N° Pedido:* ${row.numero}\n` +
                                        `*Fecha:* ${row.fecha}\n` +
                                        `*Estado:* ${row.estado}\n` +
                                        (row.NroOrden ? `*OC:* ${row.NroOrden}\n` : "") +
                                        `*Estado:* ${row.Total}\n` +
                                        `------------------------`;
                                }).join('\n');
                            client.sendMessage(from, responseMessage);
                            // conversationState[from].step = 'pedido_menu';
                            // client.sendMessage(from, "Para buscar el estado de tu pedido elige cómo:\n1) Número de pedido\n2) Con mi CUIT y Token\n\nEscribe '0' para volver atrás.");
                        } else {
                            client.sendMessage(from, 'CUIT o Token incorrectos.');
                        }
                        resetConversation(from); // Reinicia la conversación
                    });

                }
                break;

            case 'precio_producto':
                if (userMessage.toUpperCase() === 'Z') {
                    // client.sendMessage(from, "Elige una de las opcionesssss:\n1) Buscar por código\n2) Buscar en el menu\n\nEscribe '0' para volver atrás.");
                    conversationState[from].step = 'start';
                    // conversationState[from].prev = 'precio_producto';
                    handleConversation(message)
                } else {
                    if (!conversationState[from].queryCount) {
                        conversationState[from].queryCount = 0;
                    }


                    if (userMessage.length < 6) {
                        client.sendMessage(from, "Por favor, ingresa un código con al menos 6 dígitos para realizar la búsqueda.");
                    } else {
                        if (conversationState[from].campo6 !== '1' && conversationState[from].queryCount >= 3) {

                            client.sendMessage(from, "Llegaste al límite de consultas.");
                        } else {
                            conversationState[from].queryCount += 1;
                            client.sendMessage(from, "Estamos buscando el producto... ⏳");
                            const query = `SELECT a.Codigo, a.Descripcion, 
        ROUND(if(a.fabricante='YUKEN KOGYO CO.,LTD.', b.Precio,
        (ifnull(a.PrecioArmado,b.Precio))),2) AS 'Precio', 
        a.Recid,  if(a.codtransporte = '','sin', CONCAT('https://portal-distritec.com.ar/',a.codtransporte)) AS catalogo, b.NroMonedaPrecio, 
        IF(C.Stock > 0, 'si', 'no') AS stock
        FROM
        (SELECT productos.Codigo, productos.Descripcion, sum(productosinsumos.Cantidad * productosprecios.Precio) AS 'PrecioArmado' , productos.Recid, productos.TipoProducto, productos.Fabricante, productosprecios.NroLista,
        ROUND(productosprecios.Precio*(SELECT cotmoneda2 FROM monedacotizaciones ORDER BY fechahora DESC LIMIT 1),2) AS 'Precio2', productos.CodigoFabricante, 
        productos.Nombre, productos.codtransporte, productos.descripcion3
        FROM productos
        left JOIN productosinsumos ON productosinsumos.IDProducto=productos.RecID
        left JOIN productosprecios ON productosprecios.IDProducto=productosinsumos.IDProductoInsumo
        WHERE productos.codigo LIKE CONCAT(?, '%')  AND productos.Inhabilitado=0 and productos.estado=0 AND productos.Fabricante <> 'GRUPO TORNADO S.A.'
        GROUP BY productos.recid) AS A
        LEFT JOIN 
        (SELECT productosprecios.Precio AS 'Precio', productos.Recid, productosprecios.NroMonedaPrecio
        FROM productos
        left JOIN productosprecios ON productosprecios.IDProducto=productos.RecID
        WHERE  productos.codigo LIKE CONCAT(?, '%') AND productos.Inhabilitado=0  AND productosprecios.Precio<>0 
        ORDER BY productos.Codigo DESC) AS B
        ON A.RECID=B.RECID
        LEFT JOIN
        (SELECT 
        SUM(CASE productosstockmovimientos.TIPO
        WHEN 0 THEN (productosstockmovimientos.cantidad * productosstockmovimientos.Equivalencia)
        WHEN 1 THEN -(productosstockmovimientos.cantidad * productosstockmovimientos.Equivalencia)
        WHEN 2 THEN -(productosstockmovimientos.cantidad * productosstockmovimientos.Equivalencia)
        WHEN 3 THEN (productosstockmovimientos.cantidad * productosstockmovimientos.Equivalencia) ELSE 0 END) AS 'Stock', productos.recid
        FROM productos
        LEFT JOIN productosstock ON (productosstock.idproducto = productos.recid)
        LEFT JOIN productosstockmovimientos ON (productosstockmovimientos.idproducto = productos.recid)
        WHERE (productosstock.controlastock = 1 
        AND productosstockmovimientos.tipo <> 2
        AND productosstockmovimientos.tipo <> 3 
        OR productosstockmovimientos.tipo IS NULL)
        GROUP BY productos.recid) AS C
        ON A.RECID=C.RECID
        GROUP BY a.recid
        `;

                            connection2.query(query, [userMessage, userMessage], (err, results) => {
                                if (err) {
                                    client.sendMessage(from, 'Error al realizar la consulta. Inténtalo de nuevo más tarde.');
                                } else if (results.length > 0) {
                                    // Formatear la respuesta
                                    let responseMessage = results.map(row => {
                                        let icono;
                                        if (row.stock === "si") {
                                            icono = "✅";
                                        } else if (row.stock === "no") {
                                            icono = "❌";
                                        }
                                        return `*Codigo:* ${row.Codigo}\n` +
                                            `*Descripcion:* ${row.Descripcion}\n` +
                                            (row.NroMonedaPrecio === 1 ? `*Precio:* ${formatCurrency(row.Precio)}+iva\n` : `*Precio:* ${formatCurrencyUsd(row.Precio)}+iva\n`) +
                                            `*Stock:* ${icono}\n` +
                                            (row.catalogo !== 'sin' ? `*Catalogo:* ${row.catalogo}\n` : '') +
                                            `-----------------------`;
                                    }).join('\n'); // Unir todas las líneas con un salto de línea
                                    let mensajeFinal = responseMessage + "\n\nConsulta otro código o escribe 'Z' para volver atrás.";
                                    client.sendMessage(from, mensajeFinal);
                                } else {
                                    client.sendMessage(from, "Producto no encontrado.\n\nConsulta otro código o escribe 'Z' para volver atrás.");
                                }

                            });
                        }

                    }

                }
                break;

            case 'descarga_excel':
                const [desde, hasta] = userMessage.split(' ');
                console.log(desde)
                console.log(hasta)

                const detalleQuery = `SELECT facturasitems.codigo, facturasitems.cantidad, facturasitems.Descripcion, facturasitems.ImportePrecio1
                FROM facturasitems 
                JOIN facturas ON facturas.RecID = facturasitems.IDFactura
                WHERE facturas.id = ?`;

                connection2.query(detalleQuery, [selectedFactura.id], (err, detalleResults) => {
                    if (err) {
                        client.sendMessage(from, 'Error al consultar el detalle del pedido. Inténtalo de nuevo más tarde.');
                    } else if (detalleResults.length > 0) {
                        let detalleMessage = `*Detalle de la factura N° ${selectedFactura.Factura}:*\n\n` +
                            detalleResults.map(row => {
                                return `*Código:* ${row.codigo}\n` +
                                    `*Descripción:* ${row.Descripcion}\n` +
                                    `*Cantidad:* ${row.cantidad}\n` +
                                    `*Precio:* ${formatCurrency(row.ImportePrecio1)}\n` +
                                    `------------------------`;
                            }).join('\n');
                        client.sendMessage(from, detalleMessage);
                    } else {
                        client.sendMessage(from, 'No se encontraron detalles para esta factura.');
                    }
                });
                break
            default:
                resetConversation(from);
                handleConversation(message);
                break;
        }
    }
};

function formatCurrency(number) {
    return number.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
}
function formatCurrency2(number) {
    return number.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatCurrencyUsd(number) {
    return `u$s ${number.toLocaleString('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}




// Escuchar cuando llega un nuevo mensaje
client.on('message', handleConversation);



// Inicializar el cliente
client.initialize();

// Conexión MySQL
const connection2 = mysql.createConnection({
    host: '152.170.159.119',
    user: 'root',
    password: 'Distri*2019*Tec',
    database: 'distritec',
    port: 2064
});

connection2.connect((err) => {
    if (err) {
        console.error('Error conectando a MySQL:', err);
        return;
    }
    console.log('Conectado a MySQL');
});

// API para enviar mensajes
app.post('/send-message', (req, res) => {
    const { number, message } = req.body;

    console.log(`Enviando mensaje a: ${number}, Mensaje: ${message}`);

    client.sendMessage(number, message).then((response) => {
        console.log('Mensaje enviado', response);
        res.status(200).json({ success: true, response });
    }).catch((error) => {
        console.error('Error al enviar mensaje:', error);
        res.status(500).json({ success: false, error });
    });
});

app.post('/send-pdf', (req, res) => {
    const form = new formidable.IncomingForm();
    form.uploadDir = path.join(__dirname, '/uploads');
    form.keepExtensions = true;

    form.parse(req, (err, fields, files) => {
        if (err) {
            console.error('Error al procesar el formulario:', err);
            return res.status(500).json({ message: 'Error al procesar el archivo' });
        }

        console.log('Archivos recibidos:', files);

        if (!files.pdfFile || files.pdfFile.length === 0) {
            return res.status(400).json({ message: 'No se recibió un archivo PDF.' });
        }

        const phoneNumber = fields.phone + '@c.us';
        let pdfFilePath = files.pdfFile[0].filepath;  // Ruta temporal del archivo subido
        const originalFileName = files.pdfFile[0].originalFilename;  // Nombre original del archivo

        // Generamos la nueva ruta con el nombre original del archivo
        const newPdfFilePath = path.join(__dirname, 'uploads', originalFileName);

        // Renombramos el archivo en el servidor para que tenga el nombre original
        fs.renameSync(pdfFilePath, newPdfFilePath); // Renombramos el archivo

        // Enviar el archivo a WhatsApp con el nombre original
        sendPdfToWhatsApp(phoneNumber, newPdfFilePath, originalFileName)
            .then(() => {
                res.json({ message: 'PDF enviado exitosamente' });
            })
            .catch((error) => {
                console.error('Error al enviar el PDF:', error);
                res.status(500).json({ message: 'Error al enviar el PDF' });
            });
    });
});

// Función para enviar el archivo PDF a WhatsApp
async function sendPdfToWhatsApp(phone, pdfPath, originalFileName) {
    try {
        const media = MessageMedia.fromFilePath(pdfPath);  // Crear el mensaje de media desde el archivo
        await client.sendMessage(phone, media, {
            sendMediaAsDocument: true,  // Enviar como documento
            caption: `Adjunto factura por el material solicitado.\n\n⚠️Este es un mensaje automático, no lo responda. Gracias⚠️`,  // Añadir el nombre original del archivo al caption
        });
        console.log('Archivo enviado:', media);
    } catch (error) {
        console.error('Error al enviar el archivo:', error);
        throw error;
    }
}




// Iniciar el servidor
app.listen(4000, () => {
    console.log('Servidor corriendo en el puerto 4000');
});


