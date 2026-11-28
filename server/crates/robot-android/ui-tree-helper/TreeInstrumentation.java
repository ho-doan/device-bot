package io.devicebot.uitree.v1;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.hardware.display.DisplayManager;
import android.os.Bundle;
import android.view.Display;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

public final class TreeInstrumentation extends Instrumentation {
    private static final int VERSION = 1;
    private static final int SNAPSHOT = 1;
    private String token;

    @Override
    public void onCreate(Bundle args) {
        super.onCreate(args);
        token = args.getString("token");
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        try {
            serve();
            finish(Activity.RESULT_OK, result);
        } catch (IOException | RuntimeException error) {
            result.putString("error", error.getClass().getSimpleName());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void serve() throws IOException {
        if (token == null || !token.matches("[a-f0-9]{32}")) {
            throw new IOException("Invalid session token");
        }
        try (ServerSocket server = new ServerSocket()) {
            server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0));
            server.setSoTimeout(8000);
            Bundle ready = new Bundle();
            ready.putInt("device_bot_tree_port", server.getLocalPort());
            sendStatus(0, ready);
            try (Socket client = server.accept()) {
                serveClient(client);
            }
        }
    }

    private void serveClient(Socket socket) throws IOException {
        socket.setSoTimeout(4000);
        socket.setTcpNoDelay(true);
        DataInputStream input = new DataInputStream(socket.getInputStream());
        DataOutputStream output = new DataOutputStream(socket.getOutputStream());
        byte[] presentedToken = new byte[32];
        input.readFully(presentedToken);
        if (!MessageDigest.isEqual(token.getBytes(StandardCharsets.US_ASCII), presentedToken)) {
            return;
        }
        UiAutomation automation = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
        AccessibilityServiceInfo service = automation.getServiceInfo();
        service.flags &= ~AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
        automation.setServiceInfo(service);
        Display display = getTargetContext().getSystemService(DisplayManager.class)
                .getDisplay(Display.DEFAULT_DISPLAY);
        socket.setSoTimeout(0);
        output.writeByte(VERSION);
        output.flush();
        while (input.read() == SNAPSHOT) {
            byte[] xml = TreeSnapshot.capture(automation, display);
            output.writeInt(xml.length);
            output.write(xml);
            output.flush();
        }
    }
}
