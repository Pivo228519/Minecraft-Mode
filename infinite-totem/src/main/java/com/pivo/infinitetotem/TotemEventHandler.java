package com.pivo.infinitetotem;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import net.minecraft.advancements.CriteriaTriggers;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.entity.player.EntityPlayerMP;
import net.minecraft.init.Items;
import net.minecraft.init.MobEffects;
import net.minecraft.item.ItemStack;
import net.minecraft.potion.PotionEffect;
import net.minecraft.stats.StatList;
import net.minecraft.util.DamageSource;
import net.minecraft.util.EnumHand;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;
import net.minecraft.world.World;
import net.minecraftforge.event.entity.living.LivingAttackEvent;
import net.minecraftforge.event.entity.living.LivingDamageEvent;
import net.minecraftforge.event.entity.living.LivingDeathEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.EventPriority;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.PlayerEvent.PlayerLoggedOutEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import net.minecraftforge.fml.relauncher.Side;

/**
 * Keeps the vanilla Totem of Undying in the player's hand and extends it to
 * out-of-world damage (/kill and the void).
 *
 * <p>Forge 1.12.2 has no event for the totem activation itself. The vanilla
 * {@code checkTotemDeathProtection} method shrinks the held stack directly and
 * refuses {@code DamageSource.OUT_OF_WORLD}. This handler therefore:</p>
 * <ol>
 *   <li>for out-of-world damage, cancels the hit and applies the totem effects
 *       itself, without consuming the totem; below the world it also teleports
 *       the player to the surface;</li>
 *   <li>for all other fatal hits, remembers the totem stack before vanilla uses
 *       it and puts the saved stack back into the same hand afterwards;</li>
 *   <li>sees a lethal final damage value before health is reduced, remembers
 *       the totem stack in the hand that vanilla will use, and restores it if
 *       the stack became smaller.</li>
 * </ol>
 *
 * <p>All inventory changes happen on the logical server. The vanilla code does
 * the actual saving for normal damage (health, regeneration and absorption), so
 * the result also works on an integrated server and on a dedicated server.</p>
 */
@Mod.EventBusSubscriber(modid = InfiniteTotemMod.MODID)
public final class TotemEventHandler
{
    /** Duration of Regeneration II given by the vanilla 1.12.2 totem, in ticks. */
    private static final int REGENERATION_TICKS = 900;

    /** Duration of Absorption II given by the vanilla 1.12.2 totem, in ticks. */
    private static final int ABSORPTION_TICKS = 100;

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
     *
     * <p>Also handles {@code DamageSource.OUT_OF_WORLD}: vanilla 1.12.2 refuses
     * the totem for this source, so the hit is cancelled and the totem effects
     * are applied here without consuming the totem. Below the world the player
     * is moved to the surface above.</p>
     */
    @SubscribeEvent(priority = EventPriority.HIGHEST)
    public static void onLivingAttack(LivingAttackEvent event)
    {
        EntityLivingBase entity = event.getEntityLiving();
        if (!(entity instanceof EntityPlayer) || entity.world.isRemote)
        {
            return;
        }

        EntityPlayer player = (EntityPlayer) entity;
        restorePending(player);

        if (event.getSource() != DamageSource.OUT_OF_WORLD)
        {
            return;
        }

        if (!player.isEntityAlive() || player.getHealth() <= 0.0F || !hasTotem(player))
        {
            return;
        }

        // Only use the totem when this hit would actually be fatal. This lets
        // non-lethal void hits reduce health until the saving hit arrives.
        if (event.getAmount() < player.getHealth() + player.getAbsorptionAmount())
        {
            return;
        }

        event.setCanceled(true);

        if (player.posY < 0.0D)
        {
            teleportToSurface(player);
        }

        applyTotemEffects(player);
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
     * If the player dies anyway (for example from a source that bypasses
     * events), forget the pending entry. If a totem was used earlier in the
     * tick, this still puts it back before the death drops are created.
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

    private static boolean hasTotem(EntityPlayer player)
    {
        for (EnumHand hand : EnumHand.values())
        {
            ItemStack stack = player.getHeldItem(hand);
            if (stack.getItem() == Items.TOTEM_OF_UNDYING && stack.getCount() > 0)
            {
                return true;
            }
        }
        return false;
    }

    /**
     * Applies the same effects as the vanilla 1.12.2 totem plus the Fire
     * Resistance that this mod adds. The held totem is not changed.
     */
    private static void applyTotemEffects(EntityPlayer player)
    {
        player.setHealth(1.0F);
        player.clearActivePotions();
        player.addPotionEffect(new PotionEffect(MobEffects.REGENERATION, REGENERATION_TICKS, 1));
        player.addPotionEffect(new PotionEffect(MobEffects.ABSORPTION, ABSORPTION_TICKS, 1));
        player.addPotionEffect(new PotionEffect(MobEffects.FIRE_RESISTANCE, FIRE_RESISTANCE_TICKS, 0));
        player.hurtResistantTime = player.maxHurtResistantTime;

        // Byte 35 makes the client play the totem sound and particles.
        player.world.setEntityState(player, (byte) 35);

        if (player instanceof EntityPlayerMP)
        {
            EntityPlayerMP mp = (EntityPlayerMP) player;
            mp.addStat(StatList.getObjectUseStats(Items.TOTEM_OF_UNDYING));
            CriteriaTriggers.USED_TOTEM.trigger(mp, new ItemStack(Items.TOTEM_OF_UNDYING));
        }
    }

    /**
     * Moves the player to the highest solid block above the current column so
     * they stand on the surface instead of falling back into the void.
     */
    private static void teleportToSurface(EntityPlayer player)
    {
        World world = player.world;
        int x = MathHelper.floor(player.posX);
        int z = MathHelper.floor(player.posZ);
        int safeY = findSurfaceY(world, x, z);

        player.setPositionAndUpdate(x + 0.5D, safeY, z + 0.5D);
        player.motionX = 0.0D;
        player.motionY = 0.0D;
        player.motionZ = 0.0D;
        player.fallDistance = 0.0F;
        player.onGround = true;
    }

    private static int findSurfaceY(World world, int x, int z)
    {
        int maxY = Math.min(world.getActualHeight() - 1, 255);

        for (int y = maxY; y >= 0; y--)
        {
            BlockPos pos = new BlockPos(x, y, z);
            if (world.getBlockState(pos).getMaterial().blocksMovement())
            {
                return y + 1;
            }
        }

        return 64;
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
