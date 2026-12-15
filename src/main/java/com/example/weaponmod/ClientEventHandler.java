package com.example.weaponmod;

import net.minecraft.client.Minecraft;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.ItemStack;
import net.minecraftforge.client.settings.KeyConflictContext;
import net.minecraftforge.fml.client.registry.ClientRegistry;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.InputEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import net.minecraftforge.fml.relauncher.Side;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID, value = Side.CLIENT)
public class ClientEventHandler
{
    public static final KeyBinding KEY_RELOAD = new KeyBinding("key.weaponmod.reload", Keyboard.KEY_R, "key.categories.weaponmod");
    public static final KeyBinding KEY_AIM = new KeyBinding("key.weaponmod.aim", Keyboard.KEY_V, "key.categories.weaponmod");
    public static final KeyBinding KEY_INSPECT = new KeyBinding("key.weaponmod.inspect", Keyboard.KEY_I, "key.categories.weaponmod");
    public static final KeyBinding KEY_FIREMODE = new KeyBinding("key.weaponmod.firemode", Keyboard.KEY_F, "key.categories.weaponmod");
    public static final KeyBinding KEY_DETACH_SCOPE = new KeyBinding("key.weaponmod.detach_scope", Keyboard.KEY_G, "key.categories.weaponmod");
    public static final KeyBinding KEY_DETACH_GRIP = new KeyBinding("key.weaponmod.detach_grip", Keyboard.KEY_H, "key.categories.weaponmod");
    public static final KeyBinding KEY_DETACH_STOCK = new KeyBinding("key.weaponmod.detach_stock", Keyboard.KEY_J, "key.categories.weaponmod");
    public static final KeyBinding KEY_DETACH_MUZZLE = new KeyBinding("key.weaponmod.detach_muzzle", Keyboard.KEY_K, "key.categories.weaponmod");

    private static boolean aiming = false;
    private static int autoTicks = 0;
    private static int lastAutoShot = 0;
    private static boolean prevAiming = false;
    private static float baseFov = 70.0F;

    public static void init()
    {
        ClientRegistry.registerKeyBinding(KEY_RELOAD);
        ClientRegistry.registerKeyBinding(KEY_AIM);
        ClientRegistry.registerKeyBinding(KEY_INSPECT);
        ClientRegistry.registerKeyBinding(KEY_FIREMODE);
        ClientRegistry.registerKeyBinding(KEY_DETACH_SCOPE);
        ClientRegistry.registerKeyBinding(KEY_DETACH_GRIP);
        ClientRegistry.registerKeyBinding(KEY_DETACH_STOCK);
        ClientRegistry.registerKeyBinding(KEY_DETACH_MUZZLE);
    }

    @SubscribeEvent
    public static void onKey(InputEvent.KeyInputEvent event)
    {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.player == null) return;
        if (KEY_RELOAD.isPressed())
        {
            PacketHandler.INSTANCE.sendToServer(new MessageReload());
        }
        if (KEY_INSPECT.isPressed())
        {
            ItemStack held = mc.player.getHeldItemMainhand();
            if (held.getItem() instanceof GunItem)
            {
                mc.player.playSound(ModSounds.INSPECT, 0.7F, 1.0F);
            }
        }
        if (KEY_FIREMODE.isPressed())
        {
            ItemStack held = mc.player.getHeldItemMainhand();
            if (held.getItem() instanceof GunItem)
            {
                ((GunItem) held.getItem()).cycleFireMode(held);
            }
        }
        if (KEY_DETACH_SCOPE.isPressed()) PacketHandler.INSTANCE.sendToServer(new MessageDetach("SCOPE"));
        if (KEY_DETACH_GRIP.isPressed()) PacketHandler.INSTANCE.sendToServer(new MessageDetach("GRIP"));
        if (KEY_DETACH_STOCK.isPressed()) PacketHandler.INSTANCE.sendToServer(new MessageDetach("STOCK"));
        if (KEY_DETACH_MUZZLE.isPressed()) PacketHandler.INSTANCE.sendToServer(new MessageDetach("MUZZLE"));
    }

    @SubscribeEvent
    public static void onClientTick(TickEvent.ClientTickEvent event)
    {
        if (event.phase != TickEvent.Phase.END) return;
        autoTicks++;
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.player == null) return;
        ItemStack held = mc.player.getHeldItemMainhand();
        boolean gunHeld = held.getItem() instanceof GunItem;
        // ADS while right mouse button held
        aiming = gunHeld && mc.gameSettings.keyBindUseItem.isKeyDown();
        // auto fire
        if (gunHeld)
        {
            GunItem gun = (GunItem) held.getItem();
            if ("auto".equals(gun.getCurrentFireMode(held)) && Mouse.isButtonDown(0))
            {
                if (autoTicks - lastAutoShot >= gun.getCooldown())
                {
                    PacketHandler.INSTANCE.sendToServer(new MessageShoot());
                    lastAutoShot = autoTicks;
                }
            }
        }
        if (aiming && !prevAiming) baseFov = mc.gameSettings.fovSetting;
        prevAiming = aiming;
        if (held.getItem() instanceof GunItem && aiming)
        {
            GunItem gun = (GunItem) held.getItem();
            float zoom = gun.getZoom(held);
            if (baseFov == 0) baseFov = mc.gameSettings.fovSetting;
            float target = baseFov / Math.max(1.0F, zoom);
            mc.gameSettings.fovSetting += (target - mc.gameSettings.fovSetting) * 0.3F;
        }
        else
        {
            if (baseFov == 0) baseFov = mc.gameSettings.fovSetting;
            mc.gameSettings.fovSetting += (baseFov - mc.gameSettings.fovSetting) * 0.3F;
        }
    }

    // recoil applied externally
    public static void applyRecoil(Minecraft mc, GunItem gun, ItemStack stack)
    {
        float m = gun.getRecoilMultiplier(stack);
        mc.player.rotationPitch -= (2.0F + mc.player.getRNG().nextFloat() * 2.0F) * m;
        mc.player.rotationYaw += (mc.player.getRNG().nextFloat() - 0.5F) * 2.0F * m;
    }
}
