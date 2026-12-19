package com.pivo.infinitetotem;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.init.Items;
import net.minecraft.init.MobEffects;
import net.minecraft.item.ItemStack;
import net.minecraft.potion.PotionEffect;
import net.minecraft.util.EnumHand;
import net.minecraftforge.event.entity.living.LivingAttackEvent;
import net.minecraftforge.event.entity.living.LivingDamageEvent;
import net.minecraftforge.event.entity.living.LivingDeathEvent;
import net.minecraftforge.event.entity.player.PlayerEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.EventPriority;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.PlayerEvent.PlayerLoggedOutEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import net.minecraftforge.fml.relauncher.Side;

/**
 * Keeps the vanilla Totem of Undying in the player's hand.
 *
 * <p>Forge 1.12.2 has no event for the totem activation itself. The vanilla
 * {@code checkTotemDeathProtection} method shrinks the held stack directly.
 * This handler therefore:</p>
 * <ol>
 *   <li>sees a lethal final damage value before health is reduced and remembers
 *       the totem stack in the hand that vanilla will use;</li>
 *   <li>shortly after the hit, checks whether that stack became smaller;</li>
 *   <li>if it did, puts the saved stack back into the same hand.</li>
 * </ol>
 *
 * <p>All inventory changes happen on the logical server. The vanilla code does
 * the actual saving (health, regeneration and absorption), so the result also
 * works on an integrated server and on a dedicated server.</p>
 */
@Mod.EventBusSubscriber(modid = InfiniteTotemMod.MODID)
public final class TotemEventHandler
{
    /** Duration of Fire Resistance I given on activation, in ticks (40 seconds). */
    private static final int FIRE_RESISTANCE_TICKS = 800;

    private static final Map<UUID, PendingRestore> PENDING = new HashMap<>();

    private TotemEventHandler()
    {
    }

    /**
     * Runs late on the damage event, when armor, potions and absorption have
     * already been applied and the final damage value is known.
     */
    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onLivingDamage(LivingDamageEvent event)
    {
        EntityLivingBase entity = event.getEntityLiving();
        if (!(entity instanceof EntityPlayer) || entity.world.isRemote)
        {
            return;
        }

        EntityPlayer player = (EntityPlayer) entity;

        // A previous hit in the same tick may have used the totem. Put it back
        // before this new hit can be fatal.
        restorePending(player);

        // Vanilla checks the totem when health drops to zero or below.
        if (event.getAmount() < player.getHealth())
        {
            return;
        }

        // checkTotemDeathProtection checks the main hand first, then the off hand.
        for (EnumHand hand : EnumHand.values())
        {
            ItemStack stack = player.getHeldItem(hand);
            if (stack.getItem() == Items.TOTEM_OF_UNDYING && stack.getCount() > 0)
            {
                PENDING.put(player.getUniqueID(), new PendingRestore(hand, stack.copy()));
                break;
            }
        }
    }

    /**
     * Restores a consumed totem before another attack starts, so two lethal
     * hits in the same tick cannot kill the player while the totem is missing.
     */
    @SubscribeEvent(priority = EventPriority.HIGHEST)
    public static void onLivingAttack(LivingAttackEvent event)
    {
        EntityLivingBase entity = event.getEntityLiving();
        if (entity instanceof EntityPlayer && !entity.world.isRemote)
        {
            restorePending((EntityPlayer) entity);
        }
    }

    /** Covers hits taken while the player's own tick was not running. */
    @SubscribeEvent
    public static void onPlayerTick(TickEvent.PlayerTickEvent event)
    {
        if (!event.player.world.isRemote)
        {
            restorePending(event.player);
        }
    }

    /** Covers hits taken later in the same world tick, after the player's tick. */
    @SubscribeEvent
    public static void onWorldTick(TickEvent.WorldTickEvent event)
    {
        if (event.side != Side.SERVER || event.phase != TickEvent.Phase.END)
        {
            return;
        }

        for (EntityPlayer player : event.world.playerEntities)
        {
            restorePending(player);
        }
    }

    /**
     * If the player dies anyway (for example from /kill or the void, where
     * vanilla does not use the totem), restore nothing extra, but forget the
     * pending entry. If a totem was used earlier in the tick, this still puts
     * it back before the death drops are created.
     */
    @SubscribeEvent
    public static void onLivingDeath(LivingDeathEvent event)
    {
        EntityLivingBase entity = event.getEntityLiving();
        if (entity instanceof EntityPlayer && !entity.world.isRemote)
        {
            restorePending((EntityPlayer) entity);
        }
    }

    @SubscribeEvent
    public static void onPlayerLoggedOut(PlayerLoggedOutEvent event)
    {
        if (!event.player.world.isRemote)
        {
            restorePending(event.player);
        }
    }

    private static void restorePending(EntityPlayer player)
    {
        PendingRestore pending = PENDING.remove(player.getUniqueID());
        if (pending == null)
        {
            return;
        }

        ItemStack current = player.getHeldItem(pending.hand);

        // No decrease means the hit did not use the totem (cancelled, absorbed
        // by another mod, unblockable source, etc.). When the last totem is used,
        // the stack has count 0 and getItem() already returns AIR, so compare
        // only the counts. A full or larger stack is never replaced.
        if (current.getCount() >= pending.original.getCount())
        {
            return;
        }

        // Put the exact pre-hit stack back into the same hand. This restores the
        // count and also keeps any NBT data the totem had.
        player.setHeldItem(pending.hand, pending.original.copy());

        // Minecraft 1.12.2 itself only gives Regeneration II and Absorption II.
        // Fire Resistance I is added here to match the full modern totem effect.
        player.addPotionEffect(new PotionEffect(MobEffects.FIRE_RESISTANCE, FIRE_RESISTANCE_TICKS, 0));
    }

    private static final class PendingRestore
    {
        private final EnumHand hand;
        private final ItemStack original;

        private PendingRestore(EnumHand hand, ItemStack original)
        {
            this.hand = hand;
            this.original = original;
        }
    }
}
